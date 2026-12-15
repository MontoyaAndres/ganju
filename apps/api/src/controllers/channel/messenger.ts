import { Context } from 'hono';
import { deleteCookie, getCookie, setCookie } from 'hono/cookie';
import { and, eq, sql } from 'drizzle-orm';
import { db, utils as dbUtils } from '@ganju/db';
import { utils } from '@ganju/utils';

import { createChannel } from './index';
import {
  connectedAccountId,
  dispatchMetaEvents,
  handleMetaDebouncedBatch,
  metaSignedBy,
  metaWebhookVerify
} from './metaChat';
import type { ChannelRow, MetaChat } from './metaChat';
import type {
  BufferedChannelMessage,
  ChannelBufferEnvelope,
  ChannelProblemFound
} from '@ganju/utils';
import type { AppEnv } from '../../types';

// Messenger through Facebook Login for Business: the owner signs in with
// Facebook and picks one of their Pages, whose token doesn't expire. Meta
// posts every Page's events to one callback for the whole app, so the
// channel is found by the Page id in each entry.

const GRAPH = `${utils.constants.FACEBOOK_GRAPH_BASE}/${utils.constants.MESSENGER_API_VERSION}`;

interface ConnectState {
  o: string;
  p: string;
  u: string;
  l: string | null;
  // Matches a cookie set in the browser that started the sign-in.
  n: string;
  // Signing in again on a channel: the Page it answers for.
  r: string | null;
}

// Whose pick it is, handed to the dashboard. The Pages are read again with
// the sign-in's token, kept in a cookie.
interface PagesState {
  o: string;
  p: string;
  u: string;
  l: string | null;
}

interface FacebookPage {
  id: string;
  name: string;
  accessToken: string;
}

const appConfig = (c: Context<AppEnv>) => {
  const appId = utils.getEnv(c, 'MESSENGER_APP_ID');
  const appSecret = utils.getEnv(c, 'MESSENGER_APP_SECRET');
  const apiUrl = utils.getEnv(c, 'NEXT_PUBLIC_API_URL');
  const stateSecret = utils.getEnv(c, 'JWT_SECRET');
  return appId && appSecret && apiUrl && stateSecret
    ? {
        appId,
        appSecret,
        stateSecret,
        // Facebook Login for Business asks with a configuration; plain
        // Facebook Login with scopes.
        configId: utils.getEnv(c, 'MESSENGER_LOGIN_CONFIG_ID') || null,
        redirectUri: `${apiUrl}/messenger/callback`
      }
    : null;
};

const readBody = async (response: Response | null) =>
  response
    ? ((await response.json().catch(() => ({}))) as Record<string, any>)
    : {};

const metaError = (where: string, body: Record<string, any>, status = 0) =>
  new Error(`Messenger ${where}: ${body.error?.message || status}`);

/** A Page's id, name and @username, read with its token. */
export const getMessengerPage = async (
  accessToken: string,
  pageId: string,
  knownName: string | null = null
) => {
  const response = await fetch(
    `${GRAPH}/${pageId}?${new URLSearchParams({
      fields: 'id,name,username',
      access_token: accessToken
    })}`
  ).catch(() => null);
  const body = await readBody(response);
  const id = String(body.id ?? '');
  if (!response?.ok || !id) {
    // Reading the Page needs pages_read_engagement, which the sign-in
    // doesn't ask for; the name from the Page list is enough.
    if (knownName) return { id: pageId, name: knownName, username: null };
    throw metaError('Page lookup', body);
  }
  return {
    id,
    name: typeof body.name === 'string' ? body.name : null,
    username: typeof body.username === 'string' ? body.username : null
  };
};

// ---------- Connecting ----------

// Ties the sign-in to the browser that started it: the state alone could be
// handed to someone else, whose Page would then land in this project.
const CONNECT_COOKIE = 'ganju_fb_connect';
// The owner's Facebook token between the sign-in and the pick of a Page,
// encrypted. Never in a URL.
const PAGES_COOKIE = 'ganju_fb_pages';

// Whether owners can connect a Page here: an environment without the app's
// keys shows Messenger as coming soon.
const available = (c: Context<AppEnv>) =>
  c.json({ available: appConfig(c) !== null });

/** Where the dashboard sends the owner to sign in with Facebook. */
const connectStart = async (c: Context<AppEnv>) => {
  const app = appConfig(c);
  if (!app) {
    return c.json({ error: 'Connecting Messenger is not set up here.' }, 400);
  }
  const body = (await c.req.json().catch(() => ({}))) as {
    llmId?: unknown;
    channelId?: unknown;
  };
  const projectId = c.req.param('projectId') ?? '';
  const again =
    typeof body.channelId === 'string' && body.channelId
      ? await connectedAccountId(
          c,
          utils.constants.CHANNEL_PLATFORM_MESSENGER,
          projectId,
          body.channelId
        )
      : null;
  if (body.channelId && !again) {
    return c.json({ error: 'Channel not found' }, 404);
  }
  const nonce = utils.generateRandomToken(24);
  const state = await utils.mintSignedToken<ConnectState>(
    utils.constants.SIGNED_PURPOSE_MESSENGER_CONNECT,
    {
      o: c.req.param('organizationId') ?? '',
      p: projectId,
      u: c.get('user').id,
      l: typeof body.llmId === 'string' && body.llmId ? body.llmId : null,
      n: nonce,
      r: again
    },
    app.stateSecret,
    utils.constants.MESSENGER_CONNECT_STATE_TTL_MS
  );
  setCookie(c, CONNECT_COOKIE, nonce, {
    httpOnly: true,
    secure: true,
    sameSite: 'Lax',
    path: '/messenger',
    maxAge: utils.constants.MESSENGER_CONNECT_STATE_TTL_MS / 1000
  });
  const params = new URLSearchParams({
    client_id: app.appId,
    redirect_uri: app.redirectUri,
    response_type: 'code',
    state
  });
  if (app.configId) {
    params.set('config_id', app.configId);
    // Always asks, so other Pages can be picked.
    params.set('override_default_response_type', 'true');
  } else {
    params.set('scope', utils.constants.MESSENGER_SCOPES.join(','));
    params.set('auth_type', 'rerequest');
  }
  return c.json({ url: `${utils.constants.FACEBOOK_DIALOG_URL}?${params}` });
};

// What the dashboard is told: a code it words in the owner's language.
type ConnectOutcome =
  | 'connected'
  | 'canceled'
  | 'expired'
  | 'failed'
  | 'conflict'
  | 'limit'
  | 'no_pages'
  | 'other_page'
  | 'subscribe_failed';

const channelsPath = (state: { o: string; p: string } | null) =>
  state
    ? `/organization/${state.o}/project/${state.p}/channels`
    : '/organization';

const backToChannels = (
  c: Context<AppEnv>,
  state: { o: string; p: string } | null,
  params: Record<string, string>
) => {
  const web = utils.getEnv(c, 'NEXT_PUBLIC_WEB_URL') ?? '';
  return c.redirect(
    `${web}${channelsPath(state)}?${new URLSearchParams(params)}`
  );
};

const SUBSCRIBE_FAILED: ChannelProblemFound = {
  kind: 'not_receiving',
  text: "Messenger: Ganju couldn't subscribe to this Page's messages, so none arrive. Connect the Page again with Connect with Facebook."
};

// The channel this Page already has in the project being connected.
const channelInProject = async (
  c: Context<AppEnv>,
  projectId: string,
  pageId: string
) => {
  const [row] = await db
    .create(c)
    .select({ id: db.schema.channel.id })
    .from(db.schema.channel)
    .innerJoin(
      db.schema.artifact,
      eq(db.schema.channel.artifactId, db.schema.artifact.id)
    )
    .where(
      and(
        eq(db.schema.artifact.projectId, projectId),
        eq(
          db.schema.channel.platform,
          utils.constants.CHANNEL_PLATFORM_MESSENGER
        ),
        sql`${db.schema.channel.metadata}->'messenger'->'bot'->>'id' = ${pageId}`
      )
    )
    .limit(1);
  return row ?? null;
};

// Up to 1,000 Pages, so a list that never ends can't hold the request.
const PAGE_LIST_CALLS = 10;

// The Pages a Facebook user can message for, with each Page's own token.
const listPages = async (userToken: string): Promise<FacebookPage[]> => {
  const found: Record<string, unknown>[] = [];
  let after = '';
  for (let call = 0; call < PAGE_LIST_CALLS; call++) {
    const response = await fetch(
      `${GRAPH}/me/accounts?${new URLSearchParams({
        fields: 'id,name,access_token,tasks',
        limit: '100',
        access_token: userToken,
        ...(after ? { after } : {})
      })}`
    ).catch(() => null);
    const body = await readBody(response);
    if (!response?.ok || !Array.isArray(body.data)) {
      throw metaError('Page list', body, response?.status);
    }
    found.push(...body.data);
    after = body.paging?.next ? String(body.paging.cursors?.after ?? '') : '';
    if (!after) break;
  }
  return found
    .filter(
      page =>
        typeof page.id === 'string' &&
        typeof page.access_token === 'string' &&
        // Without one of these the Page can't answer messages.
        (!Array.isArray(page.tasks) ||
          page.tasks.includes('MESSAGING') ||
          page.tasks.includes('MANAGE'))
    )
    .map(page => ({
      id: page.id as string,
      name: typeof page.name === 'string' ? page.name : (page.id as string),
      accessToken: page.access_token as string
    }));
};

// Meta posts a Page's messages only once the app is subscribed to it. Each
// call replaces the fields of the one before.
const subscribePage = async (page: { id: string; accessToken: string }) => {
  const response = await fetch(
    `${GRAPH}/${page.id}/subscribed_apps?${new URLSearchParams({
      subscribed_fields: 'messages,messaging_postbacks,message_echoes',
      access_token: page.accessToken
    })}`,
    { method: 'POST' }
  ).catch(() => null);
  const body = await readBody(response);
  if (!response?.ok || body.success !== true) {
    throw metaError('webhook subscription', body, response?.status);
  }
};

// Connects a Page to the project, or gives a channel it already has a new
// token: the way back after a token was revoked.
const connectPage = async (
  c: Context<AppEnv>,
  state: { o: string; p: string; u: string; l: string | null },
  page: FacebookPage
): Promise<ConnectOutcome> => {
  try {
    const existing = await channelInProject(c, state.p, page.id);
    let channelId: string;
    if (existing) {
      channelId = existing.id;
      const info = await getMessengerPage(page.accessToken, page.id, page.name);
      const executor = db.create(c);
      await executor
        .update(db.schema.channel)
        .set({
          credentials: utils.encryptString(
            JSON.stringify({ accessToken: page.accessToken, pageId: page.id }),
            utils.getCredentialEncryptionKey(c)
          ),
          metadata: sql`jsonb_set(coalesce(${db.schema.channel.metadata}::jsonb, '{}'::jsonb), '{messenger}', ${JSON.stringify({ bot: info })}::jsonb)::json`
        })
        .where(eq(db.schema.channel.id, channelId));
      await db.channels.clearChannelProblem(executor, channelId);
    } else {
      const values = await utils.Schema.CHANNEL_CREATE.parseAsync({
        platform: utils.constants.CHANNEL_PLATFORM_MESSENGER,
        credentials: {
          accessToken: page.accessToken,
          pageId: page.id,
          pageName: page.name
        },
        llmId: state.l,
        projectId: state.p,
        userId: state.u,
        organizationId: state.o
      });
      channelId = (await createChannel(c, values)).id;
    }

    try {
      await subscribePage(page);
    } catch (error) {
      await dbUtils.handleError(c, error, {
        service: utils.constants.SERVICE_NAME_API,
        metadata: { source: 'messenger-subscribe', channelId }
      });
      // Connected but deaf: said on the channel, and connecting again
      // retries.
      await db.channels.markChannelProblem(
        db.create(c),
        channelId,
        SUBSCRIBE_FAILED
      );
      return 'subscribe_failed';
    }
    return 'connected';
  } catch (error) {
    await dbUtils.handleError(c, error, {
      service: utils.constants.SERVICE_NAME_API,
      metadata: { source: 'messenger-connect', projectId: state.p }
    });
    return utils.isPlanLimitError(error)
      ? 'limit'
      : /already connected/.test(String((error as Error)?.message))
        ? 'conflict'
        : 'failed';
  }
};

const pagesCookie = (c: Context<AppEnv>, userToken: string) =>
  setCookie(
    c,
    PAGES_COOKIE,
    utils.encryptString(userToken, utils.getCredentialEncryptionKey(c)),
    {
      httpOnly: true,
      secure: true,
      sameSite: 'Lax',
      path: '/',
      maxAge: utils.constants.MESSENGER_CONNECT_STATE_TTL_MS / 1000
    }
  );

// Facebook sends the owner back here with a one-time code. The signed state
// says whose project it is.
const connectCallback = async (c: Context<AppEnv>) => {
  const app = appConfig(c);
  const state = app
    ? await utils.verifySignedToken<ConnectState>(
        c.req.query('state') ?? '',
        utils.constants.SIGNED_PURPOSE_MESSENGER_CONNECT,
        app.stateSecret
      )
    : null;
  const nonce = getCookie(c, CONNECT_COOKIE);
  deleteCookie(c, CONNECT_COOKIE, { path: '/messenger' });
  const back = (outcome: ConnectOutcome) =>
    backToChannels(c, state, { messenger: outcome });
  if (!app || !state) return back('expired');
  if (!nonce || !state.n || !utils.timingSafeEqual(nonce, state.n)) {
    return back('expired');
  }
  const code = c.req.query('code');
  // The owner said no in Facebook's window.
  if (!code) return back('canceled');

  let pages: FacebookPage[];
  let userToken: string;
  try {
    const exchanged = await fetch(
      `${GRAPH}/oauth/access_token?${new URLSearchParams({
        client_id: app.appId,
        client_secret: app.appSecret,
        redirect_uri: app.redirectUri,
        code
      })}`
    ).catch(() => null);
    const short = await readBody(exchanged);
    if (!exchanged?.ok || typeof short.access_token !== 'string') {
      throw metaError('code exchange', short, exchanged?.status);
    }
    // A Page token got from a long-lived user token doesn't expire.
    const longResponse = await fetch(
      `${GRAPH}/oauth/access_token?${new URLSearchParams({
        grant_type: 'fb_exchange_token',
        client_id: app.appId,
        client_secret: app.appSecret,
        fb_exchange_token: short.access_token
      })}`
    ).catch(() => null);
    const long = await readBody(longResponse);
    if (!longResponse?.ok || typeof long.access_token !== 'string') {
      throw metaError('long-lived token', long, longResponse?.status);
    }
    userToken = long.access_token;
    pages = await listPages(userToken);
  } catch (error) {
    await dbUtils.handleError(c, error, {
      service: utils.constants.SERVICE_NAME_API,
      metadata: { source: 'messenger-connect', projectId: state.p }
    });
    return back('failed');
  }

  if (pages.length === 0) return back('no_pages');
  if (state.r) {
    const same = pages.find(page => page.id === state.r);
    return back(same ? await connectPage(c, state, same) : 'other_page');
  }
  if (pages.length === 1) return back(await connectPage(c, state, pages[0]));

  // Several Pages: the owner picks one on the dashboard.
  pagesCookie(c, userToken);
  const pick = await utils.mintSignedToken<PagesState>(
    utils.constants.SIGNED_PURPOSE_MESSENGER_PAGES,
    {
      o: state.o,
      p: state.p,
      u: state.u,
      l: state.l
    },
    app.stateSecret,
    utils.constants.MESSENGER_CONNECT_STATE_TTL_MS
  );
  return backToChannels(c, state, { messenger: 'pick', pages: pick });
};

/** The Pages offered after the sign-in, as the dashboard lists them. */
const pages = async (c: Context<AppEnv>) => {
  const app = appConfig(c);
  const body = (await c.req.json().catch(() => ({}))) as { pages?: unknown };
  const picking = app
    ? await utils.verifySignedToken<PagesState>(
        typeof body.pages === 'string' ? body.pages : '',
        utils.constants.SIGNED_PURPOSE_MESSENGER_PAGES,
        app.stateSecret
      )
    : null;
  const encrypted = getCookie(c, PAGES_COOKIE);
  if (
    !picking ||
    !encrypted ||
    picking.u !== c.get('user').id ||
    picking.p !== c.req.param('projectId')
  ) {
    return c.json({ outcome: 'expired' satisfies ConnectOutcome }, 410);
  }
  try {
    const found = await listPages(
      utils.decryptString(encrypted, utils.getCredentialEncryptionKey(c))
    );
    return c.json({ pages: found.map(({ id, name }) => ({ id, name })) });
  } catch (error) {
    await dbUtils.handleError(c, error, {
      service: utils.constants.SERVICE_NAME_API,
      metadata: { source: 'messenger-pages', projectId: picking.p }
    });
    return c.json({ outcome: 'failed' satisfies ConnectOutcome }, 502);
  }
};

/** The Page the owner picked. Its token is read again with theirs. */
const pick = async (c: Context<AppEnv>) => {
  const app = appConfig(c);
  const body = (await c.req.json().catch(() => ({}))) as {
    pages?: unknown;
    pageId?: unknown;
  };
  const picking = app
    ? await utils.verifySignedToken<PagesState>(
        typeof body.pages === 'string' ? body.pages : '',
        utils.constants.SIGNED_PURPOSE_MESSENGER_PAGES,
        app.stateSecret
      )
    : null;
  const encrypted = getCookie(c, PAGES_COOKIE);
  if (
    !picking ||
    !encrypted ||
    picking.u !== c.get('user').id ||
    picking.p !== c.req.param('projectId')
  ) {
    return c.json({ outcome: 'expired' satisfies ConnectOutcome }, 410);
  }
  let page: FacebookPage | undefined;
  try {
    const userToken = utils.decryptString(
      encrypted,
      utils.getCredentialEncryptionKey(c)
    );
    page = (await listPages(userToken)).find(p => p.id === body.pageId);
  } catch (error) {
    await dbUtils.handleError(c, error, {
      service: utils.constants.SERVICE_NAME_API,
      metadata: { source: 'messenger-pick', projectId: picking.p }
    });
  }
  if (!page) return c.json({ outcome: 'failed' satisfies ConnectOutcome });
  const outcome = await connectPage(c, picking, page);
  if (outcome === 'connected') deleteCookie(c, PAGES_COOKIE, { path: '/' });
  return c.json({ outcome });
};

// ---------- Chats ----------

// Meta's own inbox, where the team answers as the Page.
const PAGE_INBOX_APP_ID = '263902037430900';

const MESSENGER_CHAT: MetaChat = {
  platform: utils.constants.CHANNEL_PLATFORM_MESSENGER,
  label: 'Messenger',
  midsKey: 'messengerMids',
  messageBytes: utils.constants.MESSENGER_MESSAGE_BYTES,
  post: (credentials, payload) =>
    db.channels.postMessenger(credentials, payload),
  // Needs Meta's "Business Asset User Profile Access"; people who signed up
  // with a phone number have no name to share.
  profileName: async (credentials, customerId) => {
    const response = await fetch(
      `${GRAPH}/${customerId}?${new URLSearchParams({
        fields: 'first_name,last_name,name',
        access_token: credentials.accessToken
      })}`
    ).catch(() => null);
    const body = await readBody(response);
    const name =
      (typeof body.name === 'string' && body.name) ||
      [body.first_name, body.last_name]
        .filter(part => typeof part === 'string' && part)
        .join(' ');
    return name || null;
  },
  attachmentType: mimeType => db.channels.messengerAttachmentType(mimeType),
  readableFiles: ['image', 'file'],
  teamApps: [PAGE_INBOX_APP_ID]
};

/** A settled burst from the MessageBufferDO. */
export const handleMessengerDebouncedBatch = (
  c: Context<AppEnv>,
  channelRow: ChannelRow,
  envelope: ChannelBufferEnvelope,
  messages: BufferedChannelMessage[]
): Promise<void> =>
  handleMetaDebouncedBatch(c, MESSENGER_CHAT, channelRow, envelope, messages);

// ---------- The webhook ----------

const webhookVerify = (c: Context<AppEnv>) =>
  metaWebhookVerify(c, 'MESSENGER_WEBHOOK_VERIFY_TOKEN');

const channelForPage = async (
  c: Context<AppEnv>,
  pageId: string
): Promise<ChannelRow | null> => {
  const [row] = await db
    .create(c)
    .select()
    .from(db.schema.channel)
    .where(
      and(
        eq(
          db.schema.channel.platform,
          utils.constants.CHANNEL_PLATFORM_MESSENGER
        ),
        sql`${db.schema.channel.metadata}->'messenger'->'bot'->>'id' = ${pageId}`
      )
    )
    .limit(1);
  return row ?? null;
};

const webhook = async (c: Context<AppEnv>) => {
  const rawBody = await c.req.text();
  const secret = await metaSignedBy(
    c,
    ['MESSENGER_APP_SECRET', 'META_APP_SECRET'],
    c.req.header(utils.constants.WHATSAPP_SIGNATURE_HEADER),
    rawBody
  );
  if (!secret) return c.json({ ok: false, error: 'Invalid signature' }, 401);

  let payload: unknown;
  try {
    payload = JSON.parse(rawBody);
  } catch {
    return c.json({ ok: true });
  }
  const events = utils.messengerMessageEvents(payload);
  if (events.length === 0) {
    console.log(
      'messenger-webhook-no-message',
      utils.instagramPayloadShape(payload).join(' | ')
    );
  }
  const channels = new Map<string, ChannelRow | null>();
  // A Page with no channel here: answered and dropped.
  const channelOf = async (pageId: string) => {
    if (!channels.has(pageId)) {
      channels.set(pageId, await channelForPage(c, pageId));
    }
    const channel = channels.get(pageId) ?? null;
    if (!channel) console.log('messenger-webhook-no-channel', pageId);
    return channel;
  };
  await dispatchMetaEvents(c, MESSENGER_CHAT, events, channelOf);
  return c.json({ ok: true });
};

export const MessengerController = {
  available,
  connectStart,
  connectCallback,
  pages,
  pick,
  webhookVerify,
  webhook
};
