import { Context } from 'hono';
import { deleteCookie, getCookie, setCookie } from 'hono/cookie';
import { and, desc, eq, gt, sql } from 'drizzle-orm';
import { db, utils as dbUtils } from '@ganju/db';
import { utils } from '@ganju/utils';
import { channelFileLink } from '@ganju/containers';

import { createChannel } from './index';
import { runChannelTurn } from './runner';
import { replyLanguage } from './language';
import { bufferChannelMessage, toRunUserMessages } from './debounce';
import { readCappedBody } from './voiceNotes';
import { addOutcome, afterBotReply } from './health';
import { loadProjectChannel } from './projectChannel';
import { Plan } from '../../utils';
import type { ChannelSendOutcome } from './health';
import type { ChannelAttachment, RunUserMessage } from './runner';
import type {
  BufferedChannelFile,
  BufferedChannelMessage,
  BufferedVoiceNote,
  ChannelBufferEnvelope,
  ChannelProblemFound,
  InstagramCommentEvent,
  InstagramMessageEvent
} from '@ganju/utils';
import type { AppEnv } from '../../types';

// Instagram DMs through Instagram Login ("Business Login for Instagram"): the
// owner signs in with their professional account, no Facebook Page. Meta
// posts every account's events to one callback for the whole app, so the
// channel is found by the account id in each entry.

const GRAPH = `${utils.constants.INSTAGRAM_GRAPH_BASE}/${utils.constants.INSTAGRAM_API_VERSION}`;

interface InstagramCredentials {
  accessToken: string;
  accountId: string;
}

interface ConnectState {
  o: string;
  p: string;
  u: string;
  l: string | null;
  // Matches a cookie set in the browser that started the sign-in.
  n: string;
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

const loadCredentials = (
  c: Context<AppEnv>,
  encrypted: string
): InstagramCredentials =>
  JSON.parse(
    utils.decryptString(encrypted, utils.getCredentialEncryptionKey(c))
  ) as InstagramCredentials;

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
  const body = (await c.req.json().catch(() => ({}))) as { llmId?: unknown };
  const nonce = utils.generateRandomToken(24);
  const state = await utils.mintSignedToken<ConnectState>(
    utils.constants.SIGNED_PURPOSE_INSTAGRAM_CONNECT,
    {
      o: c.req.param('organizationId') ?? '',
      p: c.req.param('projectId') ?? '',
      u: c.get('user').id,
      l: typeof body.llmId === 'string' && body.llmId ? body.llmId : null,
      n: nonce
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
  kind: 'permission',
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

const webhookVerify = (c: Context<AppEnv>) => {
  const expected = utils.getEnv(c, 'INSTAGRAM_WEBHOOK_VERIFY_TOKEN');
  const mode = c.req.query(utils.constants.WHATSAPP_HUB_MODE_PARAM);
  const token = c.req.query(utils.constants.WHATSAPP_HUB_VERIFY_TOKEN_PARAM);
  const challenge = c.req.query(utils.constants.WHATSAPP_HUB_CHALLENGE_PARAM);
  if (
    !expected ||
    mode !== utils.constants.WHATSAPP_HUB_MODE_SUBSCRIBE ||
    !token ||
    !challenge ||
    !utils.timingSafeEqual(token, expected)
  ) {
    return c.json({ ok: false }, 403);
  }
  return c.text(challenge);
};

// Meta's docs say "the App Secret"; Instagram Login events have been seen
// signed with the Instagram app's own. Either is accepted and the one that
// matched is logged, until a live test settles it.
const signedBy = async (
  c: Context<AppEnv>,
  signature: string | undefined,
  rawBody: string
): Promise<string | null> => {
  if (!signature?.startsWith(utils.constants.WHATSAPP_SIGNATURE_PREFIX)) {
    return null;
  }
  for (const name of ['INSTAGRAM_APP_SECRET', 'META_APP_SECRET']) {
    const secret = utils.getEnv(c, name);
    if (!secret) continue;
    const expected = `${utils.constants.WHATSAPP_SIGNATURE_PREFIX}${await utils.hmacSha256Hex(secret, rawBody)}`;
    if (utils.timingSafeEqual(expected, signature)) return name;
  }
  return null;
};

type ChannelRow = typeof db.schema.channel.$inferSelect;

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
  const secret = await signedBy(
    c,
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
  for (const event of events) {
    const channel = await channelOf(event.accountId);
    if (!channel) continue;
    const work = event.isEcho
      ? handleEcho(c, channel, event)
      : handleMessage(c, channel, event);
    c.executionCtx.waitUntil(
      work.catch(error =>
        dbUtils.handleError(c, error, {
          service: utils.constants.SERVICE_NAME_API,
          metadata: {
            source: event.isEcho ? 'instagram-echo' : 'channel-runner',
            platform: utils.constants.CHANNEL_PLATFORM_INSTAGRAM,
            channelId: channel.id,
            messageId: event.mid
          }
        })
      )
    );
  }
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

const alreadyRecorded = async (
  executor: ReturnType<typeof db.create>,
  channelId: string,
  mid: string
): Promise<boolean> => {
  const [row] = await executor
    .select({ id: db.schema.channelMessage.id })
    .from(db.schema.channelMessage)
    .innerJoin(
      db.schema.channelConversation,
      eq(
        db.schema.channelMessage.conversationId,
        db.schema.channelConversation.id
      )
    )
    .where(
      and(
        eq(db.schema.channelConversation.channelId, channelId),
        eq(db.schema.channelMessage.externalMessageId, mid)
      )
    )
    .limit(1);
  return !!row;
};

// How long an echo waits before it's compared with what Ganju sent: Meta can
// echo a send before Ganju has noted it.
const ECHO_SETTLE_MS = 8_000;
const ECHO_LOOKBACK_MS = 10 * 60 * 1000;
const REMEMBERED_MIDS = 40;

// Notes a message Ganju just sent on its chat, right after the send, so its
// echo isn't taken for a person's reply. Kept on the conversation and not on
// the reply's row: an error notice has no row.
const rememberSent = async (
  c: Context<AppEnv>,
  channelId: string,
  customerId: string,
  mid: string
) => {
  if (!mid) return;
  const conversation = db.schema.channelConversation;
  await db
    .create(c)
    .update(conversation)
    .set({
      metadata: sql`jsonb_set(coalesce(${conversation.metadata}::jsonb, '{}'::jsonb), '{instagramMids}', (select coalesce(jsonb_agg(v order by i), '[]'::jsonb) from (select v, i from jsonb_array_elements(coalesce(${conversation.metadata}::jsonb->'instagramMids', '[]'::jsonb) || to_jsonb(${mid}::text)) with ordinality as t(v, i) order by i desc limit ${REMEMBERED_MIDS}) recent))::json`
    })
    .where(
      and(
        eq(conversation.channelId, channelId),
        eq(conversation.externalConversationId, customerId)
      )
    )
    .catch(failure => console.error('instagram-mid-not-saved', failure));
};

// Instagram echoes everything the account sends: Ganju's own replies, and what
// a person on the team typed in the Instagram app. Only the second is kept,
// as the team's reply, so the bot knows a person answered.
const handleEcho = async (
  c: Context<AppEnv>,
  channel: ChannelRow,
  event: InstagramMessageEvent
) => {
  // A file the team sent has no text to tell it apart from the bot's.
  if (!event.text.trim()) return;
  await new Promise(resolve => setTimeout(resolve, ECHO_SETTLE_MS));
  const executor = db.create(c);
  if (await alreadyRecorded(executor, channel.id, event.mid)) return;

  const [conversation] = await executor
    .select({
      id: db.schema.channelConversation.id,
      metadata: db.schema.channelConversation.metadata
    })
    .from(db.schema.channelConversation)
    .where(
      and(
        eq(db.schema.channelConversation.channelId, channel.id),
        eq(
          db.schema.channelConversation.externalConversationId,
          event.customerId
        )
      )
    )
    .limit(1);
  const sent = (conversation?.metadata as { instagramMids?: unknown } | null)
    ?.instagramMids;
  if (Array.isArray(sent) && sent.includes(event.mid)) return;

  // A comment's private message that couldn't be saved in the chat: told by
  // its words and by a comment this person just made.
  if (
    event.text.trim() === utils.resolveCommentReply(channel.config).message &&
    (await db.channels.commentedLately(
      executor,
      channel.id,
      event.customerId,
      new Date(Date.now() - ECHO_LOOKBACK_MS)
    ))
  ) {
    return;
  }

  // Sends that don't come through here (a broadcast, a trigger, the inbox)
  // keep only their last piece's id: the others are told by being, word for
  // word, a whole piece of something Ganju sent in this chat. Never a part
  // of one, or a person's short "Sí" would pass for the bot's.
  if (conversation) {
    const recent = await executor
      .select({ content: db.schema.channelMessage.content })
      .from(db.schema.channelMessage)
      .where(
        and(
          eq(db.schema.channelMessage.conversationId, conversation.id),
          eq(
            db.schema.channelMessage.role,
            utils.constants.ROLE_MESSAGE_ASSISTANT
          ),
          gt(
            db.schema.channelMessage.createdAt,
            new Date(Date.now() - ECHO_LOOKBACK_MS)
          )
        )
      )
      .orderBy(desc(db.schema.channelMessage.createdAt))
      .limit(10);
    const echoed = event.text.trim();
    const ours = recent.some(row => {
      const content = String(row.content ?? '');
      // A send with a file is stored with a first line naming the file,
      // which was not part of the text sent.
      const afterNote = content.includes('\n')
        ? content.slice(content.indexOf('\n') + 1)
        : '';
      return [content, afterNote].some(text =>
        utils
          .splitByBytes(text, utils.constants.INSTAGRAM_MESSAGE_BYTES)
          .some(piece => piece.trim() === echoed)
      );
    });
    if (ours) return;
  } else if (utils.isChannelErrorNotice(event.text)) {
    // A first message that failed before its chat existed: the notice had
    // no chat to be noted on.
    return;
  }

  await db.channels.recordTeamMessage(executor, {
    channel,
    externalConversationId: event.customerId,
    title: `DM · ${event.customerId}`,
    externalMessageId: event.mid,
    text: event.text
  });
};

const customerName = async (
  executor: ReturnType<typeof db.create>,
  channel: ChannelRow,
  credentials: InstagramCredentials,
  customerId: string
): Promise<string> => {
  const [known] = await executor
    .select({ name: db.schema.channelParticipant.displayName })
    .from(db.schema.channelParticipant)
    .where(
      and(
        eq(db.schema.channelParticipant.channelId, channel.id),
        eq(db.schema.channelParticipant.externalUserId, customerId)
      )
    )
    .limit(1);
  const placeholder = `user-${customerId}`;
  // The placeholder is what a failed lookup left: asked again.
  if (known?.name && known.name !== placeholder) return known.name;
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
  return name ?? (username ? `@${username}` : placeholder);
};

// What the customer sent besides text, as the bot reads it.
const attachmentNote = (type: string, url: string | null) => {
  if (type === 'story_mention')
    return '[mentioned the business in their story]';
  if (type === 'share' || type === 'ig_post')
    return `[shared a post${url ? `: ${url}` : ''}]`;
  if (type === 'ig_reel' || type === 'reel')
    return `[shared a reel${url ? `: ${url}` : ''}]`;
  return `[${type}]`;
};

const handleMessage = async (
  c: Context<AppEnv>,
  channel: ChannelRow,
  event: InstagramMessageEvent
) => {
  if (channel.status !== utils.constants.STATUS_ACTIVE) return;
  const executor = db.create(c);
  if (await alreadyRecorded(executor, channel.id, event.mid)) return;
  const credentials = loadCredentials(c, channel.credentials);

  let voice: BufferedVoiceNote | null = null;
  let file: BufferedChannelFile | null = null;
  const notes: string[] = [];
  const readsFiles = utils.resolveReadFilesEnabled(channel.config);
  for (const attachment of event.attachments) {
    if (attachment.type === 'audio' && attachment.url && !voice) {
      voice = { ref: attachment.url, mimeType: null };
    } else if (
      attachment.type === 'image' &&
      attachment.url &&
      readsFiles &&
      !file
    ) {
      file = { ref: attachment.url, mimeType: null, name: null };
    } else {
      notes.push(attachmentNote(attachment.type, attachment.url));
    }
  }
  if (event.storyReply) notes.unshift("[replying to the business's story]");
  const text = [...notes, event.text.trim()].filter(Boolean).join('\n');
  if (!text && !voice && !file) return;

  const displayName = await customerName(
    executor,
    channel,
    credentials,
    event.customerId
  );
  const envelope: ChannelBufferEnvelope = {
    channelId: channel.id,
    platform: utils.constants.CHANNEL_PLATFORM_INSTAGRAM,
    externalConversationId: event.customerId,
    conversationTitle: `DM · ${displayName}`,
    conversationScope: utils.constants.CHANNEL_CONVERSATION_SCOPE_PRIVATE,
    externalParticipantId: event.customerId,
    participantDisplayName: displayName,
    participantMetadata: null,
    delivery: { to: event.customerId }
  };
  const buffered: BufferedChannelMessage = {
    text,
    externalMessageId: event.mid,
    receivedAt: Date.now(),
    immediate: false,
    command: null,
    voice,
    file,
    origin: null
  };
  if (await bufferChannelMessage(c, channel.config, envelope, buffered)) return;
  // The buffer is unreachable: answered inline rather than dropped.
  await runTurnAndReply(
    c,
    channel,
    credentials,
    envelope,
    toRunUserMessages([buffered])
  );
};

/** A settled burst from the MessageBufferDO. */
export const handleInstagramDebouncedBatch = async (
  c: Context<AppEnv>,
  channelRow: ChannelRow,
  envelope: ChannelBufferEnvelope,
  messages: BufferedChannelMessage[]
): Promise<void> => {
  await runTurnAndReply(
    c,
    channelRow,
    loadCredentials(c, channelRow.credentials),
    envelope,
    toRunUserMessages(messages)
  );
};

// Customers' files come as links on Instagram's CDN, readable without a token.
const download = async (url: string, maxBytes: number) => {
  // Workers send no user agent, and without one Meta answers 200 with an
  // "Update Your Browser" page instead of the file.
  const response = await fetch(url, {
    headers: { 'user-agent': 'Ganju/1.0' }
  });
  const mimeType = response.headers.get('content-type');
  if (!response.ok || mimeType?.toLowerCase().startsWith('text/html')) {
    await response.body?.cancel();
    throw new Error(
      `Instagram media download failed: ${response.status} ${mimeType}`
    );
  }
  return { bytes: await readCappedBody(response, maxBytes), mimeType };
};

// Instagram shows no formatting: links keep their address, markers go.
export const markdownToInstagram = (markdown: string): string =>
  markdown
    .replace(/!\[([^\]]*)\]\(([^)]+)\)/g, '$2')
    .replace(/\[([^\]]+)\]\(([^)]+)\)/g, (_, label, url) =>
      label === url ? url : `${label} (${url})`
    )
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/(\*\*|__)(.+?)\1/g, '$2')
    .replace(/(^|[^\w*])\*(?!\s)([^*\n]+?)\*(?!\w)/g, '$1$2')
    .replace(/`{1,3}([^`]*)`{1,3}/g, '$1')
    .replace(/^\s*[-*]\s+/gm, '• ');

const sendPieces = async (
  c: Context<AppEnv>,
  channelId: string,
  credentials: InstagramCredentials,
  to: string,
  text: string
): Promise<{ outcome: ChannelSendOutcome; error: unknown }> => {
  let outcome: ChannelSendOutcome = { sent: false, problem: null };
  let error: unknown = null;
  for (const piece of utils.splitByBytes(
    text,
    utils.constants.INSTAGRAM_MESSAGE_BYTES
  )) {
    try {
      const mid = await db.channels.postInstagram(credentials, {
        recipient: { id: to },
        message: { text: piece }
      });
      await rememberSent(c, channelId, to, mid);
      outcome = addOutcome(outcome, { sent: true, problem: null });
    } catch (failure) {
      error = failure;
      const problem =
        (failure as { channelProblem?: ChannelSendOutcome['problem'] })
          ?.channelProblem ?? null;
      if (problem) outcome = addOutcome(outcome, { sent: false, problem });
    }
  }
  return { outcome, error };
};

const sendAttachment = async (
  c: Context<AppEnv>,
  credentials: InstagramCredentials,
  to: string,
  attachment: ChannelAttachment
): Promise<string> => {
  if (attachment.kind !== 'artifact' || !attachment.resource.fileKey) {
    throw new Error('Instagram takes only uploaded Knowledge files, by link.');
  }
  const resource = attachment.resource;
  const mimeType = (resource.mimeType || '').split(';')[0].trim().toLowerCase();
  const type =
    mimeType === 'image/jpeg' || mimeType === 'image/png'
      ? 'image'
      : mimeType.startsWith('video/')
        ? 'video'
        : mimeType.startsWith('audio/')
          ? 'audio'
          : mimeType === utils.constants.MIMETYPE_APPLICATION_PDF
            ? 'file'
            : null;
  if (!type) {
    throw new Error(`Instagram can't send ${mimeType || 'this file'}.`);
  }
  const url = await channelFileLink(
    {
      CRYPTO_SECRET: utils.getEnv(c, 'CRYPTO_SECRET'),
      NEXT_PUBLIC_API_URL: utils.getEnv(c, 'NEXT_PUBLIC_API_URL')
    },
    {
      id: resource.id,
      title: resource.title,
      mimeType: resource.mimeType || '',
      fileKey: resource.fileKey!,
      fileName: resource.fileName,
      size:
        resource.size === null || resource.size === undefined
          ? null
          : Number(resource.size)
    }
  );
  return db.channels.postInstagram(credentials, {
    recipient: { id: to },
    message: { attachment: { type, payload: { url } } }
  });
};

const runTurnAndReply = async (
  c: Context<AppEnv>,
  channel: { id: string; metadata?: unknown },
  credentials: InstagramCredentials,
  envelope: ChannelBufferEnvelope,
  userMessages: RunUserMessage[]
): Promise<void> => {
  const to =
    typeof (envelope.delivery as { to?: unknown })?.to === 'string'
      ? (envelope.delivery as { to: string }).to
      : envelope.externalConversationId;

  let replyText: string;
  let assistantMessageId: string | null = null;
  let attachments: ChannelAttachment[] = [];
  let sourcesFooter: string | null = null;
  try {
    const result = await runChannelTurn(c, {
      channelId: envelope.channelId,
      externalConversationId: envelope.externalConversationId,
      conversationTitle: envelope.conversationTitle,
      conversationScope: envelope.conversationScope,
      externalParticipantId: envelope.externalParticipantId,
      participantDisplayName: envelope.participantDisplayName,
      participantMetadata: envelope.participantMetadata || undefined,
      userMessages,
      downloadVoiceNote: (media, maxBytes) =>
        download(media.ref, maxBytes ?? utils.VOICE_NOTE_MAX_BYTES)
    });
    if (result.silent) return;
    replyText = result.assistantText;
    assistantMessageId = result.assistantMessageId || null;
    attachments = result.attachments;
    sourcesFooter = result.sourcesFooter;
  } catch (error) {
    const { refId } = await dbUtils.handleError(c, error, {
      service: utils.constants.SERVICE_NAME_API,
      metadata: {
        source: 'channel-runner',
        platform: utils.constants.CHANNEL_PLATFORM_INSTAGRAM,
        channelId: channel.id,
        to
      }
    });
    replyText = utils.channelErrorNotice(
      await replyLanguage(
        db.create(c),
        { channelId: channel.id, externalId: envelope.externalConversationId },
        userMessages.map(message => message.text).reverse(),
        null
      ),
      refId
    );
  }

  let body = markdownToInstagram(replyText);
  if (sourcesFooter) body = `${body}\n\n${markdownToInstagram(sourcesFooter)}`;
  const pieces = await sendPieces(c, channel.id, credentials, to, body);
  let outcome = pieces.outcome;
  const error = pieces.error;
  if (error) {
    await dbUtils.handleError(c, error, {
      service: utils.constants.SERVICE_NAME_API,
      metadata: { source: 'sendInstagramMessage', channelId: channel.id, to }
    });
  }

  for (const attachment of attachments) {
    await sendAttachment(c, credentials, to, attachment)
      .then(mid => {
        outcome = addOutcome(outcome, { sent: true, problem: null });
        return rememberSent(c, channel.id, to, mid);
      })
      .catch(failure => {
        const problem =
          (failure as { channelProblem?: ChannelSendOutcome['problem'] })
            ?.channelProblem ?? null;
        if (problem) outcome = addOutcome(outcome, { sent: false, problem });
        return dbUtils.handleError(c, failure, {
          service: utils.constants.SERVICE_NAME_API,
          metadata: {
            source: 'sendInstagramAttachment',
            channelId: channel.id,
            to,
            resourceId:
              attachment.kind === 'artifact'
                ? attachment.resource.id
                : attachment.uri
          }
        });
      });
  }

  await afterBotReply(c, channel, assistantMessageId, outcome);
};

export const InstagramController = {
  available,
  connectStart,
  connectCallback,
  comments,
  webhookVerify,
  webhook
};
