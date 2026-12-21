import { Context } from 'hono';
import { deleteCookie, getCookie, setCookie } from 'hono/cookie';
import { and, eq, sql } from 'drizzle-orm';
import { db, utils as dbUtils } from '@ganju/db';
import { utils } from '@ganju/utils';

import { createChannel } from './index';
import { loadProjectChannel } from './projectChannel';
import {
  ECHO_LOOKBACK_MS,
  connectedAccountId,
  dispatchMetaEvents,
  handleMetaDebouncedBatch,
  loadMetaCredentials,
  metaSignedBy,
  metaWebhookVerify
} from './metaChat';
import { Plan } from '../../utils';
import type { ChannelRow, MetaChat, MetaChatCredentials } from './metaChat';
import type {
  BufferedChannelMessage,
  ChannelBufferEnvelope,
  ChannelProblemFound,
  InstagramCommentEvent,
  InstagramUnsentEvent
} from '@ganju/utils';
import type { AppEnv } from '../../types';

// Instagram DMs through Unified Login (Facebook Login for Business): the
// owner signs in with Instagram or Facebook, no Facebook Page. The token is
// the business's and can reach several accounts, so calls name the account.
// Meta posts every account's events to one callback for the whole app, so
// the channel is found by the account id in each entry.

const GRAPH = `${utils.constants.FACEBOOK_GRAPH_BASE}/${utils.constants.INSTAGRAM_API_VERSION}`;

interface ConnectState {
  o: string;
  p: string;
  u: string;
  l: string | null;
  // Matches a cookie set in the browser that started the sign-in.
  n: string;
  // Signing in again on a channel: the account it answers for.
  r: string | null;
}

// Whose pick it is, handed to the dashboard. The accounts are read again
// with the sign-in's token, kept in a cookie.
interface AccountsState {
  o: string;
  p: string;
  u: string;
  l: string | null;
}

interface InstagramAccount {
  id: string;
  username: string | null;
}

interface SignIn {
  accessToken: string;
  tokenExpiresAt: string | null;
}

const appConfig = (c: Context<AppEnv>) => {
  const appId = utils.getEnv(c, 'INSTAGRAM_APP_ID');
  const appSecret = utils.getEnv(c, 'INSTAGRAM_APP_SECRET');
  const configId = utils.getEnv(c, 'INSTAGRAM_LOGIN_CONFIG_ID');
  const apiUrl = utils.getEnv(c, 'NEXT_PUBLIC_API_URL');
  const stateSecret = utils.getEnv(c, 'JWT_SECRET');
  return appId && appSecret && configId && apiUrl && stateSecret
    ? {
        appId,
        appSecret,
        configId,
        stateSecret,
        redirectUri: `${apiUrl}/instagram/callback`
      }
    : null;
};

const loadCredentials = loadMetaCredentials;

const readBody = async (response: Response | null) =>
  response
    ? ((await response.json().catch(() => ({}))) as Record<string, any>)
    : {};

const metaError = (where: string, body: Record<string, any>, status = 0) =>
  new Error(`Instagram ${where}: ${body.error?.message || status}`);

/** An account's id, username and name. */
export const getInstagramAccount = async (
  accessToken: string,
  accountId: string,
  knownUsername: string | null = null
) => {
  const response = await fetch(
    `${GRAPH}/${accountId}?${new URLSearchParams({
      fields: 'id,username,name',
      access_token: accessToken
    })}`
  ).catch(() => null);
  const body = await readBody(response);
  const id = String(body.id ?? '');
  if (!response?.ok || !id) {
    // The username from the account list is enough.
    if (knownUsername) {
      return { id: accountId, username: knownUsername, name: null };
    }
    throw metaError('account lookup', body, response?.status);
  }
  return {
    id,
    username: typeof body.username === 'string' ? body.username : knownUsername,
    name: typeof body.name === 'string' ? body.name : null
  };
};

// ---------- Connecting ----------

// Ties the sign-in to the browser that started it: the state alone could be
// handed to someone else, whose account would then land in this project.
const CONNECT_COOKIE = 'ganju_ig_connect';
// The business's token between the sign-in and the pick of an account,
// encrypted. Never in a URL.
const ACCOUNTS_COOKIE = 'ganju_ig_accounts';

// Whether owners can connect an account here: an environment without the
// app's keys shows Instagram as coming soon.
const available = (c: Context<AppEnv>) =>
  c.json({ available: appConfig(c) !== null });

/** Where the dashboard sends the owner to sign in with Instagram. */
const connectStart = async (c: Context<AppEnv>) => {
  const app = appConfig(c);
  if (!app) {
    return c.json({ error: 'Connecting Instagram is not set up here.' }, 400);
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
          utils.constants.CHANNEL_PLATFORM_INSTAGRAM,
          projectId,
          body.channelId
        )
      : null;
  if (body.channelId && !again) {
    return c.json({ error: 'Channel not found' }, 404);
  }
  const nonce = utils.generateRandomToken(24);
  const state = await utils.mintSignedToken<ConnectState>(
    utils.constants.SIGNED_PURPOSE_INSTAGRAM_CONNECT,
    {
      o: c.req.param('organizationId') ?? '',
      p: projectId,
      u: c.get('user').id,
      l: typeof body.llmId === 'string' && body.llmId ? body.llmId : null,
      n: nonce,
      r: again
    },
    app.stateSecret,
    utils.constants.INSTAGRAM_CONNECT_STATE_TTL_MS
  );
  setCookie(c, CONNECT_COOKIE, nonce, {
    httpOnly: true,
    secure: true,
    sameSite: 'Lax',
    path: '/instagram',
    maxAge: utils.constants.INSTAGRAM_CONNECT_STATE_TTL_MS / 1000
  });
  const url = `${utils.constants.INSTAGRAM_DIALOG_URL}?${new URLSearchParams({
    client_id: app.appId,
    config_id: app.configId,
    redirect_uri: app.redirectUri,
    response_type: 'code',
    override_default_response_type: 'true',
    state
  })}`;
  return c.json({ url });
};

// What the dashboard is told: a code it words in the owner's language.
type ConnectOutcome =
  | 'connected'
  | 'canceled'
  | 'expired'
  | 'failed'
  | 'conflict'
  | 'limit'
  | 'no_accounts'
  | 'other_account'
  | 'subscribe_failed';

const backToChannels = (
  c: Context<AppEnv>,
  state: { o: string; p: string } | null,
  params: Record<string, string>
) => {
  const web = utils.getEnv(c, 'NEXT_PUBLIC_WEB_URL') ?? '';
  const path = state
    ? `/organization/${state.o}/project/${state.p}/channels`
    : '/organization';
  return c.redirect(`${web}${path}?${new URLSearchParams(params)}`);
};

const SUBSCRIBE_FAILED: ChannelProblemFound = {
  kind: 'not_receiving',
  text: "Instagram: Ganju couldn't subscribe to this account's messages, so none arrive. Connect the account again with Connect with Instagram."
};

// The channel this account already has in the project being connected.
const channelInProject = async (
  c: Context<AppEnv>,
  projectId: string,
  accountId: string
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
          utils.constants.CHANNEL_PLATFORM_INSTAGRAM
        ),
        sql`${db.schema.channel.metadata}->'instagram'->'bot'->>'id' = ${accountId}`
      )
    )
    .limit(1);
  return row ?? null;
};

// Up to 1,000 accounts, so a list that never ends can't hold the request.
const ACCOUNT_LIST_CALLS = 10;

// The accounts the business shared with Ganju: also the ones from an earlier
// sign-in, since its token covers them all.
const listAccounts = async (
  accessToken: string
): Promise<InstagramAccount[]> => {
  const found: Record<string, unknown>[] = [];
  let after = '';
  for (let call = 0; call < ACCOUNT_LIST_CALLS; call++) {
    const response = await fetch(
      `${GRAPH}/me/assigned_instagram_accounts?${new URLSearchParams({
        fields: 'id,username',
        limit: '100',
        access_token: accessToken,
        ...(after ? { after } : {})
      })}`
    ).catch(() => null);
    const body = await readBody(response);
    if (!response?.ok || !Array.isArray(body.data)) {
      throw metaError('account list', body, response?.status);
    }
    found.push(...body.data);
    after = body.paging?.next ? String(body.paging.cursors?.after ?? '') : '';
    if (!after) break;
  }
  return found
    .filter(account => typeof account.id === 'string' && account.id)
    .map(account => ({
      id: account.id as string,
      username: typeof account.username === 'string' ? account.username : null
    }));
};

// Connects an account to the project, or gives a channel it already has a
// new token: the way back after a token was revoked.
const connectAccount = async (
  c: Context<AppEnv>,
  state: AccountsState,
  account: InstagramAccount,
  { accessToken, tokenExpiresAt }: SignIn
): Promise<ConnectOutcome> => {
  try {
    const existing = await channelInProject(c, state.p, account.id);
    let channelId: string;
    let withComments = false;
    if (existing) {
      channelId = existing.id;
      const bot = await getInstagramAccount(
        accessToken,
        account.id,
        account.username
      );
      const executor = db.create(c);
      await executor
        .update(db.schema.channel)
        .set({
          credentials: utils.encryptString(
            JSON.stringify({ accessToken, accountId: account.id }),
            utils.getCredentialEncryptionKey(c)
          ),
          metadata: sql`jsonb_set(coalesce(${db.schema.channel.metadata}::jsonb, '{}'::jsonb), '{instagram}', ${JSON.stringify({ bot, tokenExpiresAt })}::jsonb)::json`
        })
        .where(eq(db.schema.channel.id, channelId));
      await db.channels.clearChannelProblem(executor, channelId);
      const [saved] = await executor
        .select({ config: db.schema.channel.config })
        .from(db.schema.channel)
        .where(eq(db.schema.channel.id, channelId))
        .limit(1);
      withComments = utils.resolveCommentReply(saved?.config).enabled;
    } else {
      const values = await utils.Schema.CHANNEL_CREATE.parseAsync({
        platform: utils.constants.CHANNEL_PLATFORM_INSTAGRAM,
        credentials: {
          accessToken,
          accountId: account.id,
          ...(account.username ? { username: account.username } : {}),
          ...(tokenExpiresAt ? { tokenExpiresAt } : {})
        },
        llmId: state.l,
        projectId: state.p,
        userId: state.u,
        organizationId: state.o
      });
      channelId = (await createChannel(c, values)).id;
    }

    const credentials = { accessToken, accountId: account.id };
    try {
      await subscribeAccount(credentials, withComments);
    } catch (error) {
      await dbUtils.handleError(c, error, {
        service: utils.constants.SERVICE_NAME_API,
        metadata: { source: 'instagram-subscribe', channelId, withComments }
      });
      // An account that didn't allow its comments still gets its chats
      // answered, and the setting goes off so it doesn't read as working.
      const messagesOnly =
        withComments &&
        (await subscribeAccount(credentials).then(
          () => true,
          () => false
        ));
      if (messagesOnly) {
        await db
          .create(c)
          .update(db.schema.channel)
          .set({
            config: sql`jsonb_set(${db.schema.channel.config}::jsonb, '{commentReply,enabled}', 'false'::jsonb)::json`
          })
          .where(eq(db.schema.channel.id, channelId));
      } else {
        // Connected but deaf: said on the channel, and connecting again
        // retries.
        await db.channels.markChannelProblem(
          db.create(c),
          channelId,
          SUBSCRIBE_FAILED
        );
        return 'subscribe_failed';
      }
    }
    return 'connected';
  } catch (error) {
    await dbUtils.handleError(c, error, {
      service: utils.constants.SERVICE_NAME_API,
      metadata: { source: 'instagram-connect', projectId: state.p }
    });
    return utils.isPlanLimitError(error)
      ? 'limit'
      : /already connected/.test(String((error as Error)?.message))
        ? 'conflict'
        : 'failed';
  }
};

// Meta sends the owner back here with a one-time code. The signed state says
// whose project it is.
const connectCallback = async (c: Context<AppEnv>) => {
  const app = appConfig(c);
  const state = app
    ? await utils.verifySignedToken<ConnectState>(
        c.req.query('state') ?? '',
        utils.constants.SIGNED_PURPOSE_INSTAGRAM_CONNECT,
        app.stateSecret
      )
    : null;
  const nonce = getCookie(c, CONNECT_COOKIE);
  deleteCookie(c, CONNECT_COOKIE, { path: '/instagram' });
  const back = (outcome: ConnectOutcome) =>
    backToChannels(c, state, { instagram: outcome });
  if (!app || !state) return back('expired');
  if (!nonce || !state.n || !utils.timingSafeEqual(nonce, state.n)) {
    return back('expired');
  }
  const code = c.req.query('code');
  // The owner said no in Meta's window.
  if (!code) return back('canceled');

  let signIn: SignIn;
  let accounts: InstagramAccount[];
  try {
    const exchanged = await fetch(
      `${GRAPH}/oauth/access_token?${new URLSearchParams({
        client_id: app.appId,
        client_secret: app.appSecret,
        redirect_uri: app.redirectUri,
        code
      })}`
    ).catch(() => null);
    const body = await readBody(exchanged);
    if (!exchanged?.ok || typeof body.access_token !== 'string') {
      throw metaError('code exchange', body, exchanged?.status);
    }
    // Absent when the login configuration's token never expires.
    const expiresIn = Number(body.expires_in) || 0;
    signIn = {
      accessToken: body.access_token,
      tokenExpiresAt: expiresIn
        ? new Date(Date.now() + expiresIn * 1000).toISOString()
        : null
    };
    accounts = await listAccounts(signIn.accessToken);
  } catch (error) {
    await dbUtils.handleError(c, error, {
      service: utils.constants.SERVICE_NAME_API,
      metadata: { source: 'instagram-connect', projectId: state.p }
    });
    return back('failed');
  }

  if (accounts.length === 0) return back('no_accounts');
  if (state.r) {
    const same = accounts.find(account => account.id === state.r);
    return back(
      same ? await connectAccount(c, state, same, signIn) : 'other_account'
    );
  }
  if (accounts.length === 1) {
    return back(await connectAccount(c, state, accounts[0], signIn));
  }

  // Several accounts: the owner picks one on the dashboard.
  setCookie(
    c,
    ACCOUNTS_COOKIE,
    utils.encryptString(
      JSON.stringify(signIn),
      utils.getCredentialEncryptionKey(c)
    ),
    {
      httpOnly: true,
      secure: true,
      sameSite: 'Lax',
      path: '/',
      maxAge: utils.constants.INSTAGRAM_CONNECT_STATE_TTL_MS / 1000
    }
  );
  const pick = await utils.mintSignedToken<AccountsState>(
    utils.constants.SIGNED_PURPOSE_INSTAGRAM_ACCOUNTS,
    { o: state.o, p: state.p, u: state.u, l: state.l },
    app.stateSecret,
    utils.constants.INSTAGRAM_CONNECT_STATE_TTL_MS
  );
  return backToChannels(c, state, { instagram: 'pick', pages: pick });
};

// The pick in progress: whose it is, and the sign-in it came from.
const readPick = async (c: Context<AppEnv>, token: unknown) => {
  const app = appConfig(c);
  const picking = app
    ? await utils.verifySignedToken<AccountsState>(
        typeof token === 'string' ? token : '',
        utils.constants.SIGNED_PURPOSE_INSTAGRAM_ACCOUNTS,
        app.stateSecret
      )
    : null;
  const encrypted = getCookie(c, ACCOUNTS_COOKIE);
  if (
    !picking ||
    !encrypted ||
    picking.u !== c.get('user').id ||
    picking.p !== c.req.param('projectId')
  ) {
    return null;
  }
  try {
    const signIn = JSON.parse(
      utils.decryptString(encrypted, utils.getCredentialEncryptionKey(c))
    ) as SignIn;
    return { picking, signIn };
  } catch {
    return null;
  }
};

/** The accounts offered after the sign-in, as the dashboard lists them. */
const pages = async (c: Context<AppEnv>) => {
  const body = (await c.req.json().catch(() => ({}))) as { pages?: unknown };
  const pick = await readPick(c, body.pages);
  if (!pick) {
    return c.json({ outcome: 'expired' satisfies ConnectOutcome }, 410);
  }
  try {
    const found = await listAccounts(pick.signIn.accessToken);
    return c.json({
      pages: found.map(({ id, username }) => ({
        id,
        name: username ? `@${username}` : id
      }))
    });
  } catch (error) {
    await dbUtils.handleError(c, error, {
      service: utils.constants.SERVICE_NAME_API,
      metadata: { source: 'instagram-accounts', projectId: pick.picking.p }
    });
    return c.json({ outcome: 'failed' satisfies ConnectOutcome }, 502);
  }
};

/** The account the owner picked, checked against the sign-in's own list. */
const pick = async (c: Context<AppEnv>) => {
  const body = (await c.req.json().catch(() => ({}))) as {
    pages?: unknown;
    pageId?: unknown;
  };
  const current = await readPick(c, body.pages);
  if (!current) {
    return c.json({ outcome: 'expired' satisfies ConnectOutcome }, 410);
  }
  let account: InstagramAccount | undefined;
  try {
    account = (await listAccounts(current.signIn.accessToken)).find(
      item => item.id === body.pageId
    );
  } catch (error) {
    await dbUtils.handleError(c, error, {
      service: utils.constants.SERVICE_NAME_API,
      metadata: { source: 'instagram-pick', projectId: current.picking.p }
    });
  }
  if (!account) return c.json({ outcome: 'failed' satisfies ConnectOutcome });
  const outcome = await connectAccount(
    c,
    current.picking,
    account,
    current.signIn
  );
  if (outcome === 'connected') deleteCookie(c, ACCOUNTS_COOKIE, { path: '/' });
  return c.json({ outcome });
};

// Meta posts an account's messages only once the app is subscribed to it, and
// its comments only for an account that answers them. Each call replaces the
// fields of the one before.
const subscribeAccount = async (
  { accessToken, accountId }: MetaChatCredentials,
  withComments = false
) => {
  const response = await fetch(
    `${GRAPH}/${accountId}/subscribed_apps?${new URLSearchParams({
      subscribed_fields: `messages,messaging_postbacks${withComments ? ',comments' : ''}`,
      access_token: accessToken
    })}`,
    { method: 'POST' }
  ).catch(() => null);
  const body = await readBody(response);
  if (!response?.ok || body.success !== true) {
    throw metaError('webhook subscription', body, response?.status);
  }
};

/** Comment-to-DM turned on or off: the account's comments start or stop. */
export const syncInstagramComments = (
  c: Context<AppEnv>,
  channel: { credentials: string },
  enabled: boolean
): Promise<void> =>
  subscribeAccount(loadCredentials(c, channel.credentials), enabled);

/** What comment-to-DM did on a channel in the last 24 hours. */
const comments = async (c: Context<AppEnv>) => {
  const executor = db.create(c);
  const channel = await loadProjectChannel(
    executor,
    c.req.param('projectId') ?? '',
    c.req.param('channelId') ?? ''
  );
  if (!channel) return c.json({ error: 'Channel not found' }, 404);
  return c.json(await db.channels.commentStats(executor, channel.id));
};

// ---------- The webhook ----------

const webhookVerify = (c: Context<AppEnv>) =>
  metaWebhookVerify(c, 'INSTAGRAM_WEBHOOK_VERIFY_TOKEN');

const channelForAccount = async (
  c: Context<AppEnv>,
  accountId: string
): Promise<ChannelRow | null> => {
  const [row] = await db
    .create(c)
    .select()
    .from(db.schema.channel)
    .where(
      and(
        eq(
          db.schema.channel.platform,
          utils.constants.CHANNEL_PLATFORM_INSTAGRAM
        ),
        sql`${db.schema.channel.metadata}->'instagram'->'bot'->>'id' = ${accountId}`
      )
    )
    .limit(1);
  return row ?? null;
};

const webhook = async (c: Context<AppEnv>) => {
  const rawBody = await c.req.text();
  const secret = await metaSignedBy(
    c,
    ['INSTAGRAM_APP_SECRET', 'META_APP_SECRET'],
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

  const events = utils.instagramMessageEvents(payload);
  const comments = utils.instagramCommentEvents(payload);
  const unsent = utils.instagramUnsentEvents(payload);
  if (events.length === 0 && comments.length === 0 && unsent.length === 0) {
    console.log(
      'instagram-webhook-no-message',
      utils.instagramPayloadShape(payload).join(' | ')
    );
  }
  const channels = new Map<string, ChannelRow | null>();
  // An account with no channel here: answered and dropped.
  const channelOf = async (accountId: string) => {
    if (!channels.has(accountId)) {
      channels.set(accountId, await channelForAccount(c, accountId));
    }
    const channel = channels.get(accountId) ?? null;
    if (!channel) console.log('instagram-webhook-no-channel', accountId);
    return channel;
  };
  for (const comment of comments) {
    const channel = await channelOf(comment.accountId);
    if (!channel) continue;
    c.executionCtx.waitUntil(
      handleComment(c, channel, comment).catch(error =>
        dbUtils.handleError(c, error, {
          service: utils.constants.SERVICE_NAME_API,
          metadata: {
            source: 'instagram-comment',
            channelId: channel.id,
            commentId: comment.commentId
          }
        })
      )
    );
  }
  for (const event of unsent) {
    const channel = await channelOf(event.accountId);
    if (!channel) continue;
    c.executionCtx.waitUntil(
      handleUnsent(c, channel, event).catch(error =>
        dbUtils.handleError(c, error, {
          service: utils.constants.SERVICE_NAME_API,
          metadata: {
            source: 'instagram-unsent',
            channelId: channel.id,
            messageId: event.mid
          }
        })
      )
    );
  }
  await dispatchMetaEvents(c, INSTAGRAM_CHAT, events, channelOf);
  return c.json({ ok: true });
};

// A message still in the buffer is saved only once its burst settles: looked
// for again after this long.
const UNSENT_RETRY_MS = 20_000;

// The customer unsent a message: its text and file leave the chat, for the
// team and for the bot.
const handleUnsent = async (
  c: Context<AppEnv>,
  channel: ChannelRow,
  event: InstagramUnsentEvent
) => {
  const executor = db.create(c);
  const input = {
    channelId: channel.id,
    customerId: event.customerId,
    mid: event.mid
  };
  let result = await db.channels.markMessageUnsent(executor, input);
  if (!result.found) {
    await new Promise(resolve => setTimeout(resolve, UNSENT_RETRY_MS));
    result = await db.channels.markMessageUnsent(executor, input);
  }
  if (result.fileKeys.length > 0) {
    await c.env.STORAGE_BUCKET.delete(result.fileKeys);
  }
};

// Someone commented on one of the account's posts. When the comment matches
// the owner's rules they get the owner's message in private, once per post;
// their answer to it starts a normal chat with the bot.
const handleComment = async (
  c: Context<AppEnv>,
  channel: ChannelRow,
  event: InstagramCommentEvent
) => {
  if (channel.status !== utils.constants.STATUS_ACTIVE) return;
  const rules = utils.resolveCommentReply(channel.config);
  if (!rules.enabled || !rules.message) return;
  // A reply under a comment is people talking to each other, and the
  // account's own comments include the public reply below.
  if (event.isReply || event.fromId === event.accountId) return;
  const own = (
    channel.metadata as { instagram?: { bot?: { username?: string } } } | null
  )?.instagram?.bot?.username;
  if (own && event.username.toLowerCase() === own.toLowerCase()) return;
  if (
    !rules.everyComment &&
    !utils.matchedCommentKeyword(event.text, rules.keywords)
  ) {
    return;
  }

  const executor = db.create(c);
  // Without a plan the bot wouldn't answer the chat this opens.
  const [project] = await executor
    .select({ organizationId: db.schema.project.organizationId })
    .from(db.schema.artifact)
    .innerJoin(
      db.schema.project,
      eq(db.schema.project.id, db.schema.artifact.projectId)
    )
    .where(eq(db.schema.artifact.id, channel.artifactId))
    .limit(1);
  if (!project) return;
  const cap = await Plan.checkMessageCap(executor, project.organizationId);
  if (cap.noPlan) return;

  const claimed = await db.channels.claimComment(executor, {
    channelId: channel.id,
    commentId: event.commentId,
    mediaId: event.mediaId,
    userId: event.fromId,
    dailyLimit: rules.dailyLimit
  });
  if (!claimed) return;

  const credentials = loadCredentials(c, channel.credentials);
  let sent: { messageId: string; recipientId: string };
  try {
    sent = await db.channels.postInstagramMessage(credentials, {
      recipient: { comment_id: event.commentId },
      message: { text: rules.message }
    });
  } catch (failure) {
    // Kept on the comment, where the owner sees it: a busy post whose
    // messages fail would fill the error log.
    await db.channels.finishComment(
      executor,
      channel.id,
      event.commentId,
      failure instanceof Error ? failure.message : String(failure)
    );
    const problem = (failure as { channelProblem?: ChannelProblemFound | null })
      ?.channelProblem;
    if (problem) {
      await db.channels.markChannelProblem(executor, channel.id, problem);
    }
    return;
  }
  // First, and fast: the message's echo is compared with what is saved. The
  // message went out either way, so the comment is closed as sent.
  await db.channels
    .recordCommentMessage(executor, {
      channelId: channel.id,
      externalConversationId: sent.recipientId || event.fromId,
      title: `DM · ${event.username ? `@${event.username}` : event.fromId}`,
      externalMessageId: sent.messageId,
      text: rules.message,
      commentId: event.commentId,
      commentText: event.text
    })
    .catch(error =>
      dbUtils.handleError(c, error, {
        service: utils.constants.SERVICE_NAME_API,
        metadata: {
          source: 'instagram-comment-record',
          channelId: channel.id,
          commentId: event.commentId
        }
      })
    );
  await db.channels.finishComment(executor, channel.id, event.commentId, null);

  if (rules.publicReply) {
    const response = await fetch(`${GRAPH}/${event.commentId}/replies`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${credentials.accessToken}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ message: rules.publicReply })
    }).catch(() => null);
    const body = await readBody(response);
    if (!response?.ok || body.error) {
      throw metaError('public comment reply', body, response?.status);
    }
  }
};

// ---------- Chats ----------

const INSTAGRAM_CHAT: MetaChat = {
  platform: utils.constants.CHANNEL_PLATFORM_INSTAGRAM,
  label: 'Instagram',
  midsKey: 'instagramMids',
  messageBytes: utils.constants.INSTAGRAM_MESSAGE_BYTES,
  post: (credentials, payload) =>
    db.channels.postInstagram(credentials, payload),
  profileName: async (credentials, customerId) => {
    // Works once the customer has written; the name can be empty.
    const response = await fetch(
      `${GRAPH}/${customerId}?${new URLSearchParams({
        fields: 'name,username',
        access_token: credentials.accessToken
      })}`
    ).catch(() => null);
    const body = await readBody(response);
    const name = typeof body.name === 'string' && body.name ? body.name : null;
    const username =
      typeof body.username === 'string' && body.username ? body.username : null;
    return name ?? (username ? `@${username}` : null);
  },
  attachmentType: mimeType =>
    mimeType === 'image/jpeg' || mimeType === 'image/png'
      ? 'image'
      : mimeType.startsWith('video/')
        ? 'video'
        : mimeType.startsWith('audio/')
          ? 'audio'
          : mimeType === utils.constants.MIMETYPE_APPLICATION_PDF
            ? 'file'
            : null,
  readableFiles: ['image'],
  // A comment's private message that couldn't be saved in the chat: told by
  // its words and by a comment this person just made.
  ownEcho: async (executor, channel, event) =>
    event.text.trim() === utils.resolveCommentReply(channel.config).message &&
    db.channels.commentedLately(
      executor,
      channel.id,
      event.customerId,
      new Date(Date.now() - ECHO_LOOKBACK_MS)
    )
};

/** A settled burst from the MessageBufferDO. */
export const handleInstagramDebouncedBatch = (
  c: Context<AppEnv>,
  channelRow: ChannelRow,
  envelope: ChannelBufferEnvelope,
  messages: BufferedChannelMessage[]
): Promise<void> =>
  handleMetaDebouncedBatch(c, INSTAGRAM_CHAT, channelRow, envelope, messages);

export const InstagramController = {
  available,
  connectStart,
  connectCallback,
  pages,
  pick,
  comments,
  webhookVerify,
  webhook
};
