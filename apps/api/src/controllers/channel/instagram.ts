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
import type { ChannelRow, MetaChat } from './metaChat';
import type {
  BufferedChannelMessage,
  ChannelBufferEnvelope,
  ChannelProblemFound,
  InstagramCommentEvent
} from '@ganju/utils';
import type { AppEnv } from '../../types';

// Instagram DMs through Instagram Login ("Business Login for Instagram"): the
// owner signs in with their professional account, no Facebook Page. Meta
// posts every account's events to one callback for the whole app, so the
// channel is found by the account id in each entry.

const GRAPH = `${utils.constants.INSTAGRAM_GRAPH_BASE}/${utils.constants.INSTAGRAM_API_VERSION}`;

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

const appConfig = (c: Context<AppEnv>) => {
  const appId = utils.getEnv(c, 'INSTAGRAM_APP_ID');
  const appSecret = utils.getEnv(c, 'INSTAGRAM_APP_SECRET');
  const apiUrl = utils.getEnv(c, 'NEXT_PUBLIC_API_URL');
  const stateSecret = utils.getEnv(c, 'JWT_SECRET');
  return appId && appSecret && apiUrl && stateSecret
    ? {
        appId,
        appSecret,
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
  new Error(
    `Instagram ${where}: ${body.error?.message || body.error_message || status}`
  );

/** The account behind a token: its webhook id, username and name. */
export const getInstagramAccount = async (accessToken: string) => {
  const response = await fetch(
    `${GRAPH}/me?${new URLSearchParams({
      fields: 'user_id,username,name',
      access_token: accessToken
    })}`
  ).catch(() => null);
  const body = await readBody(response);
  // `user_id` is the id webhooks carry; `id` is scoped to the app.
  const id = String(body.user_id ?? '');
  if (!response?.ok || !id) throw metaError('account lookup', body);
  return {
    id,
    username: typeof body.username === 'string' ? body.username : null,
    name: typeof body.name === 'string' ? body.name : null
  };
};

// ---------- Connecting ----------

// Ties the sign-in to the browser that started it: the state alone could be
// handed to someone else, whose account would then land in this project.
const CONNECT_COOKIE = 'ganju_ig_connect';

/** Where the dashboard sends the owner to sign in with Instagram. */
// Whether owners can connect an account here: an environment without the
// app's keys shows Instagram as coming soon.
const available = (c: Context<AppEnv>) =>
  c.json({ available: appConfig(c) !== null });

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
  const url = `${utils.constants.INSTAGRAM_AUTHORIZE_URL}?${new URLSearchParams(
    {
      client_id: app.appId,
      redirect_uri: app.redirectUri,
      response_type: 'code',
      scope: utils.constants.INSTAGRAM_SCOPES.join(','),
      state,
      // Always asks, so another account can be picked.
      force_reauth: 'true'
    }
  )}`;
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
  | 'other_account'
  | 'subscribe_failed';

const backToChannels = (
  c: Context<AppEnv>,
  state: ConnectState | null,
  outcome: ConnectOutcome
) => {
  const web = utils.getEnv(c, 'NEXT_PUBLIC_WEB_URL') ?? '';
  const path = state
    ? `/organization/${state.o}/project/${state.p}/channels`
    : '/organization';
  return c.redirect(
    `${web}${path}?${new URLSearchParams({ instagram: outcome })}`
  );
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

// Instagram sends the owner back here with a one-time code. The signed state
// says whose project it is; the code is good once, for an hour.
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
  if (!app || !state) return backToChannels(c, null, 'expired');
  if (!nonce || !state.n || !utils.timingSafeEqual(nonce, state.n)) {
    return backToChannels(c, state, 'expired');
  }
  const code = c.req.query('code');
  // The owner said no in Instagram's window.
  if (!code) return backToChannels(c, state, 'canceled');

  try {
    const exchanged = await fetch(utils.constants.INSTAGRAM_TOKEN_URL, {
      method: 'POST',
      body: new URLSearchParams({
        client_id: app.appId,
        client_secret: app.appSecret,
        grant_type: 'authorization_code',
        redirect_uri: app.redirectUri,
        // Instagram appends "#_" to the code in some redirects.
        code: code.replace(/#_$/, '')
      })
    }).catch(() => null);
    const short = await readBody(exchanged);
    const shortToken = String(
      short.access_token ?? short.data?.[0]?.access_token ?? ''
    );
    if (!exchanged?.ok || !shortToken) {
      throw metaError('code exchange', short, exchanged?.status);
    }

    const longResponse = await fetch(
      `${utils.constants.INSTAGRAM_GRAPH_BASE}/access_token?${new URLSearchParams(
        {
          grant_type: 'ig_exchange_token',
          client_secret: app.appSecret,
          access_token: shortToken
        }
      )}`
    ).catch(() => null);
    const long = await readBody(longResponse);
    const accessToken = String(long.access_token ?? '');
    if (!longResponse?.ok || !accessToken) {
      throw metaError('long-lived token', long, longResponse?.status);
    }
    const expiresIn = Number(long.expires_in) || 60 * 24 * 60 * 60;
    const tokenExpiresAt = new Date(
      Date.now() + expiresIn * 1000
    ).toISOString();

    // Connecting an account the project already has renews its access: the
    // way back after a token expired or was revoked.
    const account = await getInstagramAccount(accessToken);
    if (state.r && state.r !== account.id) {
      return backToChannels(c, state, 'other_account');
    }
    const existing = await channelInProject(c, state.p, account.id);
    let channelId: string;
    let withComments = false;
    if (existing) {
      channelId = existing.id;
      const executor = db.create(c);
      await executor
        .update(db.schema.channel)
        .set({
          credentials: utils.encryptString(
            JSON.stringify({ accessToken, accountId: account.id }),
            utils.getCredentialEncryptionKey(c)
          ),
          metadata: sql`jsonb_set(jsonb_set(coalesce(${db.schema.channel.metadata}::jsonb, '{}'::jsonb), '{instagram,tokenExpiresAt}', ${JSON.stringify(tokenExpiresAt)}::jsonb), '{instagram,bot}', ${JSON.stringify(account)}::jsonb)::json`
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
        credentials: { accessToken, tokenExpiresAt },
        llmId: state.l,
        projectId: state.p,
        userId: state.u,
        organizationId: state.o
      });
      channelId = (await createChannel(c, values)).id;
    }

    try {
      await subscribeAccount(accessToken, withComments);
    } catch (error) {
      await dbUtils.handleError(c, error, {
        service: utils.constants.SERVICE_NAME_API,
        metadata: { source: 'instagram-subscribe', channelId, withComments }
      });
      // An account that didn't allow its comments still gets its chats
      // answered, and the setting goes off so it doesn't read as working.
      const messagesOnly =
        withComments &&
        (await subscribeAccount(accessToken).then(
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
        return backToChannels(c, state, 'subscribe_failed');
      }
    }
    return backToChannels(c, state, 'connected');
  } catch (error) {
    await dbUtils.handleError(c, error, {
      service: utils.constants.SERVICE_NAME_API,
      metadata: { source: 'instagram-connect', projectId: state.p }
    });
    const outcome: ConnectOutcome = utils.isPlanLimitError(error)
      ? 'limit'
      : /already connected/.test(String((error as Error)?.message))
        ? 'conflict'
        : 'failed';
    return backToChannels(c, state, outcome);
  }
};

// Meta posts an account's messages only once the app is subscribed to it, and
// its comments only for an account that answers them. Each call replaces the
// fields of the one before.
const subscribeAccount = async (accessToken: string, withComments = false) => {
  const response = await fetch(
    `${GRAPH}/me/subscribed_apps?${new URLSearchParams({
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
  subscribeAccount(
    loadCredentials(c, channel.credentials).accessToken,
    enabled
  );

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
  // Meta's docs say "the App Secret"; Instagram Login events come signed
  // with the Instagram app's own.
  const secret = await metaSignedBy(
    c,
    ['INSTAGRAM_APP_SECRET', 'META_APP_SECRET'],
    c.req.header(utils.constants.WHATSAPP_SIGNATURE_HEADER),
    rawBody
  );
  if (!secret) return c.json({ ok: false, error: 'Invalid signature' }, 401);
  console.log('instagram-webhook-signed-with', secret);

  let payload: unknown;
  try {
    payload = JSON.parse(rawBody);
  } catch {
    return c.json({ ok: true });
  }

  const events = utils.instagramMessageEvents(payload);
  const comments = utils.instagramCommentEvents(payload);
  if (events.length === 0 && comments.length === 0) {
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
  await dispatchMetaEvents(c, INSTAGRAM_CHAT, events, channelOf);
  return c.json({ ok: true });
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
  comments,
  webhookVerify,
  webhook
};
