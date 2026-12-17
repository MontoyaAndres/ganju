import { Context } from 'hono';
import { and, desc, eq, gt, sql } from 'drizzle-orm';
import { db, utils as dbUtils } from '@ganju/db';
import { utils } from '@ganju/utils';
import { channelFileLink } from '@ganju/containers';

import { runChannelTurn } from './runner';
import { replyLanguage } from './language';
import { bufferChannelMessage, toRunUserMessages } from './debounce';
import { readCappedBody } from './voiceNotes';
import { addOutcome, afterBotReply, noteChannelReceives } from './health';
import type { ChannelSendOutcome } from './health';
import type { ChannelAttachment, RunUserMessage } from './runner';
import type {
  BufferedChannelFile,
  BufferedChannelMessage,
  BufferedVoiceNote,
  ChannelBufferEnvelope,
  InstagramAttachment,
  InstagramMessageEvent
} from '@ganju/utils';
import type { AppEnv } from '../../types';

// Customers' chats on Instagram and Messenger: Meta sends both the same
// `messaging` events and takes the same replies. What differs is described
// by a MetaChat.

export type ChannelRow = typeof db.schema.channel.$inferSelect;
type Executor = ReturnType<typeof db.create>;

export interface MetaChatCredentials {
  accessToken: string;
  // Instagram: the professional account.
  accountId?: string;
  // Messenger: the Page.
  pageId?: string;
}

export interface MetaChat {
  platform:
    | typeof utils.constants.CHANNEL_PLATFORM_INSTAGRAM
    | typeof utils.constants.CHANNEL_PLATFORM_MESSENGER;
  label: 'Instagram' | 'Messenger';
  // Where a chat keeps the ids of the messages Ganju sent in it.
  midsKey: 'instagramMids' | 'messengerMids';
  messageBytes: number;
  post: (
    credentials: MetaChatCredentials,
    payload: Record<string, unknown>
  ) => Promise<string>;
  // The customer's name or @username, when Meta shares it.
  profileName: (
    credentials: MetaChatCredentials,
    customerId: string
  ) => Promise<string | null>;
  // What a file is sent as, or null when it can't be.
  attachmentType: (mimeType: string) => string | null;
  // The customer's own files the bot can read when the channel allows it.
  readableFiles: string[];
  // An echo of a message Ganju sent without noting it, told some other way.
  ownEcho?: (
    executor: Executor,
    channel: ChannelRow,
    event: InstagramMessageEvent
  ) => Promise<boolean>;
  // The apps a person on the team answers from. An echo signed by any other
  // app is Ganju's own or an automatic message, not a person's.
  teamApps?: string[];
}

export const loadMetaCredentials = (
  c: Context<AppEnv>,
  encrypted: string
): MetaChatCredentials =>
  JSON.parse(
    utils.decryptString(encrypted, utils.getCredentialEncryptionKey(c))
  ) as MetaChatCredentials;

const alreadyRecorded = async (
  executor: Executor,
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
export const ECHO_LOOKBACK_MS = 10 * 60 * 1000;
const REMEMBERED_MIDS = 40;

// Notes a message Ganju just sent on its chat, right after the send, so its
// echo isn't taken for a person's reply. Kept on the conversation and not on
// the reply's row: an error notice has no row.
const rememberSent = async (
  c: Context<AppEnv>,
  chat: MetaChat,
  channelId: string,
  customerId: string,
  mid: string
) => {
  if (!mid) return;
  const conversation = db.schema.channelConversation;
  const path = sql.raw(`'{${chat.midsKey}}'`);
  const key = sql.raw(`'${chat.midsKey}'`);
  await db
    .create(c)
    .update(conversation)
    .set({
      metadata: sql`jsonb_set(coalesce(${conversation.metadata}::jsonb, '{}'::jsonb), ${path}, (select coalesce(jsonb_agg(v order by i), '[]'::jsonb) from (select v, i from jsonb_array_elements(coalesce(${conversation.metadata}::jsonb->${key}, '[]'::jsonb) || to_jsonb(${mid}::text)) with ordinality as t(v, i) order by i desc limit ${REMEMBERED_MIDS}) recent))::json`
    })
    .where(
      and(
        eq(conversation.channelId, channelId),
        eq(conversation.externalConversationId, customerId)
      )
    )
    .catch(failure => console.error(`${chat.platform}-mid-not-saved`, failure));
};

// Meta echoes everything the account or Page sends: Ganju's own replies, and
// what a person on the team typed in Meta's apps. Only the second is kept,
// as the team's reply, so the bot knows a person answered.
export const handleMetaEcho = async (
  c: Context<AppEnv>,
  chat: MetaChat,
  channel: ChannelRow,
  event: InstagramMessageEvent
) => {
  if (chat.teamApps && event.appId && !chat.teamApps.includes(event.appId)) {
    console.log(`${chat.platform}-echo-not-a-person`, event.appId);
    return;
  }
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
  const sent = (conversation?.metadata as Record<string, unknown> | null)?.[
    chat.midsKey
  ];
  if (Array.isArray(sent) && sent.includes(event.mid)) return;
  if (await chat.ownEcho?.(executor, channel, event)) return;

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
          .splitByBytes(text, chat.messageBytes)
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
  executor: Executor,
  chat: MetaChat,
  channel: ChannelRow,
  credentials: MetaChatCredentials,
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
  const name = await chat
    .profileName(credentials, customerId)
    .catch(() => null);
  return name ?? placeholder;
};

const UNSEEN_KINDS: Record<string, string> = {
  image: 'a photo',
  video: 'a video',
  file: 'a file'
};

// Messenger's thumbs-up, in its three sizes.
const LIKE_STICKERS = new Set([
  '369239263222822',
  '369239343222814',
  '369239383222810'
]);

// What the customer sent besides text, as the bot reads it.
const attachmentNote = ({ type, url, stickerId }: InstagramAttachment) => {
  if (stickerId)
    return LIKE_STICKERS.has(stickerId) ? '👍' : '[sent a sticker]';
  // The preview of a link.
  if (type === 'fallback') return `[shared a link${url ? `: ${url}` : ''}]`;
  if (type === 'story_mention')
    return '[mentioned the business in their story]';
  if (type === 'share' || type === 'ig_post')
    return `[shared a post${url ? `: ${url}` : ''}]`;
  if (type === 'ig_reel' || type === 'reel')
    return `[shared a reel${url ? `: ${url}` : ''}]`;
  // A bare "[image]" left the bot guessing what the photo showed.
  const kind = UNSEEN_KINDS[type];
  if (kind) return `[sent ${kind} you can't see; ask what it shows]`;
  return `[${type}]`;
};

export const handleMetaMessage = async (
  c: Context<AppEnv>,
  chat: MetaChat,
  channel: ChannelRow,
  event: InstagramMessageEvent
) => {
  if (channel.status !== utils.constants.STATUS_ACTIVE) return;
  const executor = db.create(c);
  if (await alreadyRecorded(executor, channel.id, event.mid)) return;
  await noteChannelReceives(c, channel);
  const credentials = loadMetaCredentials(c, channel.credentials);

  let voice: BufferedVoiceNote | null = null;
  const files: BufferedChannelFile[] = [];
  const notes: string[] = [];
  const readsFiles = utils.resolveReadFilesEnabled(channel.config);
  let sticker = false;
  for (const attachment of event.attachments) {
    if (attachment.stickerId) {
      // Meta lists one sticker twice in the same message.
      if (!sticker) notes.push(attachmentNote(attachment));
      sticker = true;
    } else if (attachment.type === 'audio' && attachment.url && !voice) {
      voice = { ref: attachment.url, mimeType: null };
    } else if (
      chat.readableFiles.includes(attachment.type) &&
      attachment.url &&
      readsFiles
    ) {
      files.push({ ref: attachment.url, mimeType: null, name: null });
    } else if (attachment.type !== 'fallback' || !event.text.trim()) {
      // A link's preview adds nothing to the text that has the link.
      notes.push(attachmentNote(attachment));
    }
  }
  if (event.storyReply) notes.unshift("[replying to the business's story]");
  const text = [...notes, event.text.trim()].filter(Boolean).join('\n');
  if (!text && !voice && files.length === 0) return;

  const displayName = await customerName(
    executor,
    chat,
    channel,
    credentials,
    event.customerId
  );
  const envelope: ChannelBufferEnvelope = {
    channelId: channel.id,
    platform: chat.platform,
    externalConversationId: event.customerId,
    conversationTitle: `DM · ${displayName}`,
    conversationScope: utils.constants.CHANNEL_CONVERSATION_SCOPE_PRIVATE,
    externalParticipantId: event.customerId,
    participantDisplayName: displayName,
    participantMetadata: null,
    delivery: { to: event.customerId }
  };
  const first: BufferedChannelMessage = {
    text,
    externalMessageId: event.mid,
    receivedAt: Date.now(),
    immediate: false,
    command: null,
    voice,
    file: files[0] ?? null,
    origin: null
  };
  // A message holds one file: the rest of an album goes as messages of its
  // own, under ids the buffer can tell apart.
  const messages = [
    first,
    ...files.slice(1).map((file, i) => ({
      ...first,
      text: '',
      externalMessageId: `${event.mid}#${i + 2}`,
      voice: null,
      file
    }))
  ];
  if (await bufferChannelMessage(c, channel.config, envelope, messages)) return;
  // The buffer is unreachable: answered inline rather than dropped.
  await runMetaTurn(
    c,
    chat,
    channel,
    credentials,
    envelope,
    toRunUserMessages(messages)
  );
};

/** A settled burst from the MessageBufferDO. */
export const handleMetaDebouncedBatch = (
  c: Context<AppEnv>,
  chat: MetaChat,
  channelRow: ChannelRow,
  envelope: ChannelBufferEnvelope,
  messages: BufferedChannelMessage[]
): Promise<void> =>
  runMetaTurn(
    c,
    chat,
    channelRow,
    loadMetaCredentials(c, channelRow.credentials),
    envelope,
    toRunUserMessages(messages)
  );

/** The Page or account a channel of this project answers for, by its id. */
export const connectedAccountId = async (
  c: Context<AppEnv>,
  platform: string,
  projectId: string,
  channelId: string
): Promise<string | null> => {
  const [row] = await db
    .create(c)
    .select({ metadata: db.schema.channel.metadata })
    .from(db.schema.channel)
    .innerJoin(
      db.schema.artifact,
      eq(db.schema.channel.artifactId, db.schema.artifact.id)
    )
    .where(
      and(
        eq(db.schema.channel.id, channelId),
        eq(db.schema.channel.platform, platform),
        eq(db.schema.artifact.projectId, projectId)
      )
    )
    .limit(1);
  const saved = (
    row?.metadata as Record<string, { bot?: { id?: unknown } }> | null
  )?.[platform]?.bot?.id;
  return typeof saved === 'string' && saved ? saved : null;
};

// Customers' files come as links on Meta's CDN, readable without a token.
const download = async (chat: MetaChat, url: string, maxBytes: number) => {
  // Workers send no user agent, and without one Meta answers 200 with an
  // "Update Your Browser" page instead of the file.
  const response = await fetch(url, {
    headers: { 'user-agent': 'Ganju/1.0' }
  });
  const mimeType = response.headers.get('content-type');
  if (!response.ok || mimeType?.toLowerCase().startsWith('text/html')) {
    await response.body?.cancel();
    throw new Error(
      `${chat.label} media download failed: ${response.status} ${mimeType}`
    );
  }
  return { bytes: await readCappedBody(response, maxBytes), mimeType };
};

// Instagram and Messenger show no formatting: links keep their address,
// markers go.
export const markdownToPlainChat = (markdown: string): string =>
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

const problemOf = (failure: unknown) =>
  (failure as { channelProblem?: ChannelSendOutcome['problem'] })
    ?.channelProblem ?? null;

const sendPieces = async (
  c: Context<AppEnv>,
  chat: MetaChat,
  channelId: string,
  credentials: MetaChatCredentials,
  to: string,
  text: string
): Promise<{ outcome: ChannelSendOutcome; error: unknown }> => {
  let outcome: ChannelSendOutcome = { sent: false, problem: null };
  let error: unknown = null;
  for (const piece of utils.splitByBytes(text, chat.messageBytes)) {
    try {
      const mid = await chat.post(credentials, {
        recipient: { id: to },
        message: { text: piece }
      });
      await rememberSent(c, chat, channelId, to, mid);
      outcome = addOutcome(outcome, { sent: true, problem: null });
    } catch (failure) {
      error = failure;
      const problem = problemOf(failure);
      if (problem) outcome = addOutcome(outcome, { sent: false, problem });
    }
  }
  return { outcome, error };
};

const sendAttachment = async (
  c: Context<AppEnv>,
  chat: MetaChat,
  credentials: MetaChatCredentials,
  to: string,
  attachment: ChannelAttachment
): Promise<string> => {
  if (attachment.kind !== 'artifact' || !attachment.resource.fileKey) {
    throw new Error(
      `${chat.label} takes only uploaded Knowledge files, by link.`
    );
  }
  const resource = attachment.resource;
  const mimeType = (resource.mimeType || '').split(';')[0].trim().toLowerCase();
  const type = chat.attachmentType(mimeType);
  if (!type) {
    throw new Error(`${chat.label} can't send ${mimeType || 'this file'}.`);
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
  return chat.post(credentials, {
    recipient: { id: to },
    message: { attachment: { type, payload: { url } } }
  });
};

const runMetaTurn = async (
  c: Context<AppEnv>,
  chat: MetaChat,
  channel: { id: string; metadata?: unknown },
  credentials: MetaChatCredentials,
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
        download(chat, media.ref, maxBytes ?? utils.VOICE_NOTE_MAX_BYTES)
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
        platform: chat.platform,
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

  let body = markdownToPlainChat(replyText);
  if (sourcesFooter) body = `${body}\n\n${markdownToPlainChat(sourcesFooter)}`;
  const pieces = await sendPieces(c, chat, channel.id, credentials, to, body);
  let outcome = pieces.outcome;
  if (pieces.error) {
    await dbUtils.handleError(c, pieces.error, {
      service: utils.constants.SERVICE_NAME_API,
      metadata: {
        source: `send${chat.label}Message`,
        channelId: channel.id,
        to
      }
    });
  }

  for (const attachment of attachments) {
    await sendAttachment(c, chat, credentials, to, attachment)
      .then(mid => {
        outcome = addOutcome(outcome, { sent: true, problem: null });
        return rememberSent(c, chat, channel.id, to, mid);
      })
      .catch(failure => {
        const problem = problemOf(failure);
        if (problem) outcome = addOutcome(outcome, { sent: false, problem });
        return dbUtils.handleError(c, failure, {
          service: utils.constants.SERVICE_NAME_API,
          metadata: {
            source: `send${chat.label}Attachment`,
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

/** Dispatches a webhook's messages to their channels, in the background. */
export const dispatchMetaEvents = async (
  c: Context<AppEnv>,
  chat: MetaChat,
  events: InstagramMessageEvent[],
  channelOf: (accountId: string) => Promise<ChannelRow | null>
) => {
  for (const event of events) {
    const channel = await channelOf(event.accountId);
    if (!channel) continue;
    const work = event.isEcho
      ? handleMetaEcho(c, chat, channel, event)
      : handleMetaMessage(c, chat, channel, event);
    c.executionCtx.waitUntil(
      work.catch(error =>
        dbUtils.handleError(c, error, {
          service: utils.constants.SERVICE_NAME_API,
          metadata: {
            source: event.isEcho ? `${chat.platform}-echo` : 'channel-runner',
            platform: chat.platform,
            channelId: channel.id,
            messageId: event.mid
          }
        })
      )
    );
  }
};

// Meta signs each webhook with an app's secret: the first of `names` set
// that matches is returned.
export const metaSignedBy = async (
  c: Context<AppEnv>,
  names: string[],
  signature: string | undefined,
  rawBody: string
): Promise<string | null> => {
  if (!signature?.startsWith(utils.constants.WHATSAPP_SIGNATURE_PREFIX)) {
    return null;
  }
  for (const name of names) {
    const secret = utils.getEnv(c, name);
    if (!secret) continue;
    const expected = `${utils.constants.WHATSAPP_SIGNATURE_PREFIX}${await utils.hmacSha256Hex(secret, rawBody)}`;
    if (utils.timingSafeEqual(expected, signature)) return name;
  }
  return null;
};

export const metaWebhookVerify = (c: Context<AppEnv>, tokenName: string) => {
  const expected = utils.getEnv(c, tokenName);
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
