import { and, desc, eq, gt, inArray, lt, or, sql } from 'drizzle-orm';
import { utils } from '@ganju/utils';

import * as schema from './schema';
import { lastTemplatesRead, syncWhatsappTemplates } from './whatsappTemplates';
import type {
  ChannelMediaFile,
  ChannelMediaSender,
  ChannelProblem,
  ChannelProblemFound
} from '@ganju/utils';
import type { DbExecutor } from './usage';

const { constants } = utils;

// Messages a function or a trigger sends on a project's channels: to a
// customer the bot has spoken with, or to a chat the bot is in (the staff
// group). The channel's tokens stay here; user code names a participant or a
// chat. Each message is recorded on its conversation as the bot's, tagged
// with where it came from, so the bot's next turn knows the customer was
// told. Not counted or billed as an assistant reply.

export class ChannelSendError extends Error {
  readonly status: 400 | 403 | 404 | 409 | 429 | 502;
  // Set when nothing will send on this channel until the owner fixes it.
  readonly channelProblem: ChannelProblemFound | null;

  constructor(
    message: string,
    status: ChannelSendError['status'] = 400,
    channelProblem: ChannelProblemFound | null = null
  ) {
    super(message);
    this.name = 'ChannelSendError';
    this.status = status;
    this.channelProblem = channelProblem;
  }
}

// The owner's test of a customer message, sent to themselves: left out of
// the daily limits and labelled in the bot's history.
export const CHANNEL_MESSAGE_SOURCE_TRIGGER_TEST = 'trigger-test' as const;
// A broadcast's message: not the bot answering, so it doesn't use up the
// daily limit per customer.
export const CHANNEL_MESSAGE_SOURCE_BROADCAST = 'broadcast' as const;

export interface ChannelMessageSource {
  // A function's own ctx.channels call, a trigger's chat / customer message,
  // or the owner's test of a customer message, sent to themselves.
  // A person on the team: `name` is where they wrote from ('app' for the
  // WhatsApp Business app or WhatsApp Web).
  kind:
    | 'function'
    | 'trigger'
    | typeof CHANNEL_MESSAGE_SOURCE_TRIGGER_TEST
    | typeof CHANNEL_MESSAGE_SOURCE_BROADCAST
    | typeof utils.CHANNEL_MESSAGE_SOURCE_COMMENT
    | typeof utils.CHANNEL_MESSAGE_SOURCE_TEAM;
  name: string;
  // The member who wrote it, for a reply from the dashboard.
  member?: { id: string; name: string };
}

export interface ChannelTemplate {
  name: string;
  language: string;
  params?: string[];
}

/** A file of the project's Knowledge sent with a message, by id or uri. */
export interface ChannelMedia {
  resourceId?: string;
  uri?: string;
}

export interface ChannelSendResult {
  messageId: string;
  conversationId: string;
  channelId: string;
  platform: string;
  // What went out: free text, or the template outside WhatsApp's window.
  sent: 'text' | 'template';
  // The file that went with it, by title.
  file?: string;
}

// Where a message's metadata says it came from: 'function', 'trigger' or
// 'trigger-test'.
export const CHANNEL_MESSAGE_SOURCE_KEY = 'source';

// WhatsApp takes free-form messages only within 24 hours of the customer's
// last message.
export const WHATSAPP_WINDOW_MS = 24 * 60 * 60 * 1000;

const COMMENT_LIMIT_WINDOW_MS = 24 * 60 * 60 * 1000;
// Meta takes a private reply up to 7 days after the comment; the rest is for
// not writing again to someone who comments twice on one post.
const COMMENT_KEPT_MS = 30 * 24 * 60 * 60 * 1000;
const MAX_TEXT = 4000;

type ChannelRow = typeof schema.channel.$inferSelect;

interface Credentials {
  botToken?: string;
  accessToken?: string;
  phoneNumberId?: string;
  businessAccountId?: string;
  // Instagram: the professional account the token acts for.
  accountId?: string;
  // Messenger: the Page the token acts for.
  pageId?: string;
}

const credentialsOf = (
  channel: ChannelRow,
  encryptionKey: string
): Credentials => {
  try {
    return JSON.parse(
      utils.decryptString(channel.credentials, encryptionKey)
    ) as Credentials;
  } catch {
    throw new ChannelSendError(
      "This channel's credentials can't be read; connect it again.",
      409
    );
  }
};

const cleanText = (text: unknown): string => {
  if (typeof text !== 'string' || !text.trim()) {
    throw new ChannelSendError('A message needs "text".');
  }
  if (text.length > MAX_TEXT) {
    throw new ChannelSendError(`A message is at most ${MAX_TEXT} characters.`);
  }
  return text.trim();
};

// Long text goes out in pieces each platform accepts, cut at a line break
// or a space when there is one.
const pieces = (text: string, limit: number): string[] => {
  const out: string[] = [];
  let rest = text;
  while (rest.length > limit) {
    let cut = rest.lastIndexOf('\n', limit);
    if (cut < limit / 2) cut = rest.lastIndexOf(' ', limit);
    if (cut < limit / 2) cut = limit;
    out.push(rest.slice(0, cut).trimEnd());
    rest = rest.slice(cut).trimStart();
  }
  if (rest) out.push(rest);
  return out;
};

const readJson = async (
  response: Response | null
): Promise<Record<string, unknown>> =>
  response
    ? ((await response.json().catch(() => ({}))) as Record<string, unknown>)
    : {};

const failed = (
  platform: string,
  detail: unknown,
  channelProblem: ChannelProblemFound | null = null
) =>
  new ChannelSendError(
    `${platform} refused the message${detail ? `: ${String(detail).slice(0, 300)}` : '.'}`,
    502,
    channelProblem
  );

// One plain-text message, never markup: what a function or a row says is
// sent as written. Returns the platform's id of the last piece.
const sendText = async (
  channel: ChannelRow,
  credentials: Credentials,
  chatId: string,
  text: string
): Promise<string> => {
  let lastId = '';
  // The owner's test chat has no platform: the recorded row is the message.
  if (channel.platform === constants.CHANNEL_PLATFORM_TEST) return lastId;
  if (channel.platform === constants.CHANNEL_PLATFORM_TELEGRAM) {
    for (const piece of pieces(text, constants.TELEGRAM_MESSAGE_LIMIT)) {
      const response = await fetch(
        `${constants.TELEGRAM_API_BASE}/bot${credentials.botToken}/sendMessage`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            chat_id: chatId,
            text: piece,
            link_preview_options: { is_disabled: true }
          })
        }
      ).catch(() => null);
      const body = await readJson(response);
      if (!response?.ok || body.ok !== true)
        throw failed(
          'Telegram',
          body.description,
          response?.status === 401 ? utils.TELEGRAM_TOKEN_PROBLEM : null
        );
      lastId = String(
        (body.result as { message_id?: number } | undefined)?.message_id ?? ''
      );
    }
    return lastId;
  }
  if (channel.platform === constants.CHANNEL_PLATFORM_WHATSAPP) {
    for (const piece of pieces(text, constants.WHATSAPP_MESSAGE_LIMIT)) {
      lastId = await postWhatsapp(credentials, {
        messaging_product: 'whatsapp',
        recipient_type: 'individual',
        ...utils.whatsappRecipient(chatId),
        type: 'text',
        text: { body: piece, preview_url: false }
      });
    }
    return lastId;
  }
  if (channel.platform === constants.CHANNEL_PLATFORM_SLACK) {
    // Slack reads <!channel>, <@U…> and links in any text: escaped, they
    // show as typed and ping nobody. Each piece on its own, so a cut never
    // falls inside an entity.
    const escape = (piece: string) =>
      piece.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    for (const raw of pieces(text, constants.SLACK_MESSAGE_LIMIT)) {
      const piece = escape(raw);
      const response = await fetch(
        `${constants.SLACK_API_BASE}/chat.postMessage`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${credentials.botToken}`,
            'Content-Type': 'application/json; charset=utf-8'
          },
          // mrkdwn off: the text is shown as written.
          body: JSON.stringify({
            channel: chatId,
            text: piece,
            mrkdwn: false,
            unfurl_links: false,
            unfurl_media: false
          })
        }
      ).catch(() => null);
      const body = await readJson(response);
      if (body.ok !== true) {
        throw failed(
          'Slack',
          body.error,
          utils.slackChannelProblem(body.error)
        );
      }
      lastId = String(body.ts ?? '');
    }
    return lastId;
  }
  if (channel.platform === constants.CHANNEL_PLATFORM_DISCORD) {
    for (const piece of pieces(text, constants.DISCORD_MESSAGE_LIMIT)) {
      const response = await fetch(
        `${constants.DISCORD_API_BASE}/channels/${encodeURIComponent(chatId)}/messages`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bot ${credentials.botToken}`,
            'Content-Type': 'application/json'
          },
          // Never pings anyone.
          body: JSON.stringify({
            content: piece,
            allowed_mentions: { parse: [] }
          })
        }
      ).catch(() => null);
      const body = await readJson(response);
      if (!response?.ok) {
        throw failed(
          'Discord',
          body.message,
          response?.status === 401 ? utils.DISCORD_TOKEN_PROBLEM : null
        );
      }
      lastId = String(body.id ?? '');
    }
    return lastId;
  }
  if (channel.platform === constants.CHANNEL_PLATFORM_INSTAGRAM) {
    for (const piece of utils.splitByBytes(
      text,
      constants.INSTAGRAM_MESSAGE_BYTES
    )) {
      lastId = await postInstagram(credentials, {
        recipient: { id: chatId },
        message: { text: piece }
      });
    }
    return lastId;
  }
  if (channel.platform === constants.CHANNEL_PLATFORM_MESSENGER) {
    for (const piece of utils.splitByBytes(
      text,
      constants.MESSENGER_MESSAGE_BYTES
    )) {
      lastId = await postMessenger(credentials, {
        recipient: { id: chatId },
        message: { text: piece }
      });
    }
    return lastId;
  }
  throw new ChannelSendError(
    `Ganju can't send messages on ${channel.platform} channels.`
  );
};

// Messenger's send API, with the Page's token. The message's id. Only
// answers inside the 24 hours: Ganju sends no message tags.
export const postMessenger = async (
  credentials: { accessToken?: string; pageId?: string },
  payload: Record<string, unknown>
): Promise<string> => {
  const response = await fetch(
    `${constants.FACEBOOK_GRAPH_BASE}/${constants.MESSENGER_API_VERSION}/${credentials.pageId}/messages`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${credentials.accessToken}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ messaging_type: 'RESPONSE', ...payload })
    }
  ).catch(() => null);
  const body = await readJson(response);
  if (!response?.ok || body.error) {
    const error = body.error as
      { code?: number; error_subcode?: number; message?: string } | undefined;
    throw failed(
      'Messenger',
      error?.message,
      utils.messengerChannelProblem(error)
    );
  }
  return String(body.message_id ?? '');
};

// Instagram's send API, with the account's token. The message's id.
export const postInstagram = async (
  credentials: { accessToken?: string; accountId?: string },
  payload: Record<string, unknown>
): Promise<string> =>
  (await postInstagramMessage(credentials, payload)).messageId;

/** The same, with who got it: a private reply is addressed to a comment. */
export const postInstagramMessage = async (
  credentials: { accessToken?: string; accountId?: string },
  payload: Record<string, unknown>
): Promise<{ messageId: string; recipientId: string }> => {
  const response = await fetch(
    `${constants.FACEBOOK_GRAPH_BASE}/${constants.INSTAGRAM_API_VERSION}/${credentials.accountId}/messages`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${credentials.accessToken}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(payload)
    }
  ).catch(() => null);
  const body = await readJson(response);
  if (!response?.ok || body.error) {
    const error = body.error as { code?: number; message?: string } | undefined;
    throw failed(
      'Instagram',
      error?.message,
      error?.code === 190
        ? {
            kind: 'token',
            text: `Instagram: ${error.message ?? 'the access was removed or expired.'} Connect the account again with Connect with Instagram.`
          }
        : null
    );
  }
  return {
    messageId: String(body.message_id ?? ''),
    recipientId: String(body.recipient_id ?? '')
  };
};

// What Instagram takes by link, by the file's type.
const instagramAttachmentType = (mimeType: string): string => {
  const type = mimeType.split(';')[0].trim().toLowerCase();
  if (type === 'image/jpeg' || type === 'image/png') return 'image';
  if (type.startsWith('video/')) return 'video';
  if (type.startsWith('audio/')) return 'audio';
  if (type === constants.MIMETYPE_APPLICATION_PDF) return 'file';
  throw new ChannelSendError(
    'Instagram takes images, videos, audio and PDFs only.',
    409
  );
};

const MESSENGER_IMAGES = new Set(['image/jpeg', 'image/png', 'image/gif']);

// Messenger takes any file, but refuses other images sent as one.
export const messengerAttachmentType = (mimeType: string): string => {
  const type = mimeType.split(';')[0].trim().toLowerCase();
  if (MESSENGER_IMAGES.has(type)) return 'image';
  if (type.startsWith('video/')) return 'video';
  if (type.startsWith('audio/')) return 'audio';
  return 'file';
};

const postWhatsapp = async (
  credentials: Credentials,
  payload: Record<string, unknown>
): Promise<string> => {
  const response = await fetch(
    `${constants.WHATSAPP_API_BASE}/${constants.WHATSAPP_API_VERSION}/${credentials.phoneNumberId}/messages`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${credentials.accessToken}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(payload)
    }
  ).catch(() => null);
  const body = await readJson(response);
  if (!response?.ok) {
    const error = body.error as
      | { code?: number; message?: string; error_data?: { details?: string } }
      | undefined;
    // Meta's codes in words; one a retry won't fix is final.
    const { text, retry } = utils.whatsappSendError(
      error?.code,
      error?.error_data?.details ?? error?.message
    );
    throw new ChannelSendError(
      `WhatsApp: ${text}`,
      retry ? 502 : 409,
      utils.whatsappChannelProblem(error?.code, text)
    );
  }
  return String(
    (body.messages as { id?: string }[] | undefined)?.[0]?.id ?? ''
  );
};

/** Keeps the first problem until a send works; true when it was new. */
export const markChannelProblem = async (
  executor: DbExecutor,
  channelId: string,
  found: ChannelProblemFound,
  now = new Date()
): Promise<boolean> => {
  const problem: ChannelProblem = {
    kind: found.kind,
    text: found.text,
    at: now.toISOString(),
    notifiedAt: null
  };
  const rows = await executor
    .update(schema.channel)
    .set({
      metadata: sql`jsonb_set(coalesce(${schema.channel.metadata}::jsonb, '{}'::jsonb), ${`{${utils.CHANNEL_PROBLEM_KEY}}`}::text[], ${JSON.stringify(problem)}::jsonb)::json`
    })
    .where(
      and(
        eq(schema.channel.id, channelId),
        sql`(${schema.channel.metadata}::jsonb -> ${utils.CHANNEL_PROBLEM_KEY}) IS NULL`
      )
    )
    .returning({ id: schema.channel.id });
  return rows.length > 0;
};

/** After a send that worked: a channel that receives nothing stays flagged. */
export const clearSendProblem = async (
  executor: DbExecutor,
  channelId: string
): Promise<void> => {
  await executor
    .update(schema.channel)
    .set({
      metadata: sql`(${schema.channel.metadata}::jsonb - ${utils.CHANNEL_PROBLEM_KEY}::text)::json`
    })
    .where(
      and(
        eq(schema.channel.id, channelId),
        sql`(${schema.channel.metadata}::jsonb -> ${utils.CHANNEL_PROBLEM_KEY}) IS NOT NULL`,
        sql`${schema.channel.metadata}::jsonb -> ${utils.CHANNEL_PROBLEM_KEY} ->> 'kind' IS DISTINCT FROM ${utils.CHANNEL_NOT_RECEIVING}`
      )
    );
};

/** Messages arrive again; any other problem stays flagged. */
export const clearNotReceiving = async (
  executor: DbExecutor,
  channelId: string
): Promise<void> => {
  await executor
    .update(schema.channel)
    .set({
      metadata: sql`(${schema.channel.metadata}::jsonb - ${utils.CHANNEL_PROBLEM_KEY}::text)::json`
    })
    .where(
      and(
        eq(schema.channel.id, channelId),
        sql`${schema.channel.metadata}::jsonb -> ${utils.CHANNEL_PROBLEM_KEY} ->> 'kind' = ${utils.CHANNEL_NOT_RECEIVING}`
      )
    );
};

/** The owner connected the channel again. */
export const clearChannelProblem = async (
  executor: DbExecutor,
  channelId: string
): Promise<void> => {
  await executor
    .update(schema.channel)
    .set({
      metadata: sql`(${schema.channel.metadata}::jsonb - ${utils.CHANNEL_PROBLEM_KEY}::text)::json`
    })
    .where(
      and(
        eq(schema.channel.id, channelId),
        sql`(${schema.channel.metadata}::jsonb -> ${utils.CHANNEL_PROBLEM_KEY}) IS NOT NULL`
      )
    );
};

/** The admins were emailed about this problem; a newer one isn't touched. */
export const markChannelProblemNotified = async (
  executor: DbExecutor,
  channelId: string,
  problemAt: string,
  now = new Date()
): Promise<void> => {
  await executor
    .update(schema.channel)
    .set({
      metadata: sql`jsonb_set(${schema.channel.metadata}::jsonb, ${`{${utils.CHANNEL_PROBLEM_KEY},notifiedAt}`}::text[], ${JSON.stringify(now.toISOString())}::jsonb)::json`
    })
    .where(
      and(
        eq(schema.channel.id, channelId),
        sql`${schema.channel.metadata}::jsonb -> ${utils.CHANNEL_PROBLEM_KEY} ->> 'at' = ${problemAt}`
      )
    );
};

// Every send on a channel row goes through here, so a broken channel is
// flagged whichever path found it, and a working send clears the flag.
const watchSend = async <T>(
  executor: DbExecutor,
  channel: ChannelRow,
  send: () => Promise<T>
): Promise<T> => {
  try {
    const out = await send();
    if (utils.readChannelProblem(channel.metadata)) {
      await clearSendProblem(executor, channel.id).catch(() => undefined);
    }
    return out;
  } catch (error) {
    if (error instanceof ChannelSendError && error.channelProblem) {
      await markChannelProblem(
        executor,
        channel.id,
        error.channelProblem
      ).catch(() => undefined);
    }
    throw error;
  }
};

const loadChannel = async (
  executor: DbExecutor,
  artifactId: string,
  channelId: string,
  // A person may still answer from the dashboard while the bot is paused.
  allowPaused = false
): Promise<ChannelRow> => {
  const [channel] = await executor
    .select()
    .from(schema.channel)
    .where(
      and(
        eq(schema.channel.id, channelId),
        eq(schema.channel.artifactId, artifactId)
      )
    )
    .limit(1);
  if (!channel) {
    throw new ChannelSendError(
      `There is no channel ${channelId} in this project.`,
      404
    );
  }
  if (!allowPaused && channel.status !== constants.STATUS_ACTIVE) {
    throw new ChannelSendError(
      `The ${channel.platform} channel is paused.`,
      409
    );
  }
  return channel;
};

const record = async (
  executor: DbExecutor,
  input: {
    channelId: string;
    conversationId: string;
    participantId: string | null;
    content: string;
    externalMessageId: string;
    source: ChannelMessageSource;
    template?: ChannelTemplate;
    // What the person wrote under the post, for a comment's private message.
    commentText?: string;
  }
) => {
  const [row] = await executor
    .insert(schema.channelMessage)
    .values({
      role: constants.ROLE_MESSAGE_ASSISTANT,
      content: input.content,
      externalMessageId: input.externalMessageId || null,
      conversationId: input.conversationId,
      participantId: input.participantId,
      metadata: {
        [CHANNEL_MESSAGE_SOURCE_KEY]: input.source.kind,
        [input.source.kind]: input.source.name,
        ...(input.source.member ? { member: input.source.member } : {}),
        ...(input.template ? { template: input.template } : {}),
        ...(input.commentText !== undefined
          ? { commentText: input.commentText }
          : {})
      }
    })
    .returning({ id: schema.channelMessage.id });
  await executor
    .update(schema.channelConversation)
    .set({
      messageCount: sql`(${schema.channelConversation.messageCount}::int + 1)::int`,
      lastMessageAt: new Date()
    })
    .where(eq(schema.channelConversation.id, input.conversationId));
  await executor
    .update(schema.channel)
    .set({ messageCount: sql`(${schema.channel.messageCount}::int + 1)::int` })
    .where(eq(schema.channel.id, input.channelId));
  return row.id;
};

/**
 * Serializes work on one chat until the transaction ends, so a customer's
 * message and the team's reply arriving together can't each open the chat.
 * Keyed on every spelling of a WhatsApp number, so both land on one lock.
 */
export const lockConversation = async (
  tx: DbExecutor,
  channelId: string,
  externalConversationId: string
): Promise<void> => {
  const key = [...utils.whatsappIdVariants(externalConversationId)].sort()[0];
  await tx.execute(
    sql`select pg_advisory_xact_lock(hashtext(${`conversation:${channelId}:${key}`}))`
  );
};

/**
 * The id a WhatsApp customer's chat is kept under. Meta names a customer by
 * their number, by a user id, or both, and which ones it sends changes when
 * they hide or share the number: the chat they already have is found by
 * either, so it doesn't split in two. A new customer goes by their number
 * when there is one.
 */
export const resolveWhatsappCustomerId = async (
  executor: DbExecutor,
  input: { channelId: string; number?: string | null; userId?: string | null }
): Promise<string> => {
  const number = input.number || '';
  const userId = input.userId || '';
  if (!number && !userId) return '';
  const conversation = schema.channelConversation;
  const numbers = number ? utils.whatsappIdVariants(number) : [];
  const chats = await executor
    .select({ id: conversation.externalConversationId })
    .from(conversation)
    .where(
      and(
        eq(conversation.channelId, input.channelId),
        inArray(conversation.externalConversationId, [
          ...numbers,
          ...(userId ? [userId] : [])
        ])
      )
    );
  if (chats.some(chat => numbers.includes(chat.id))) return number;
  if (chats.length > 0) return userId;
  // No chat under an id Meta sent: one filed under their other id, which
  // an earlier message carried.
  const participant = schema.channelParticipant;
  const [known] = await executor
    .select({ id: participant.externalUserId })
    .from(participant)
    .where(
      and(
        eq(participant.channelId, input.channelId),
        or(
          userId
            ? sql`${participant.metadata}->>'whatsappUserId' = ${userId}`
            : undefined,
          number
            ? inArray(sql`${participant.metadata}->>'whatsappNumber'`, numbers)
            : undefined
        )
      )
    )
    .limit(1);
  return known?.id ?? (number || userId);
};

/**
 * Keeps the user id Meta sent beside a customer's number on a receipt, so a
 * later message carrying only the user id finds their chat.
 */
export const rememberWhatsappUserId = async (
  executor: DbExecutor,
  input: { channelId: string; number: string; userId: string }
): Promise<void> => {
  const table = schema.channelParticipant;
  await executor
    .update(table)
    .set({
      metadata: sql`(coalesce(${table.metadata}::jsonb, '{}'::jsonb) || ${JSON.stringify({ whatsappUserId: input.userId })}::jsonb)::json`
    })
    .where(
      and(
        eq(table.channelId, input.channelId),
        inArray(table.externalUserId, utils.whatsappIdVariants(input.number)),
        sql`${table.metadata}->>'whatsappUserId' is distinct from ${input.userId}`
      )
    );
};

/**
 * A message a person on the team wrote in a customer's chat from the WhatsApp
 * Business app or WhatsApp Web: recorded as the business's, and the chat
 * passes to a person, or back to the bot when it is the handback keyword. The
 * chat is opened if the team wrote first. Null when Meta sent it before.
 */
export const recordTeamMessage = async (
  executor: DbExecutor,
  input: {
    channel: { id: string; config: unknown };
    // The customer's number as the echo gives it.
    externalConversationId: string;
    title: string;
    externalMessageId: string;
    text: string;
    now?: Date;
  }
): Promise<{ conversationId: string; handback: boolean } | null> => {
  const now = input.now ?? new Date();
  const handback = utils.isHandbackKeyword(input.text, input.channel.config);
  // Meta may spell a number differently from the customer's own messages
  // (Mexico's 52 and 521): the chat is found under any spelling.
  const ids = utils.whatsappIdVariants(input.externalConversationId);
  return executor.transaction(async tx => {
    await lockConversation(tx, input.channel.id, input.externalConversationId);
    const [seen] = await tx
      .select({ id: schema.channelMessage.id })
      .from(schema.channelMessage)
      .innerJoin(
        schema.channelConversation,
        eq(schema.channelConversation.id, schema.channelMessage.conversationId)
      )
      .where(
        and(
          eq(schema.channelConversation.channelId, input.channel.id),
          eq(schema.channelMessage.externalMessageId, input.externalMessageId)
        )
      )
      .limit(1);
    if (seen) return null;

    const conversation = await openConversation(
      tx,
      input.channel.id,
      ids,
      input.title
    );
    const [participant] = await tx
      .select({ id: schema.channelParticipant.id })
      .from(schema.channelParticipant)
      .where(
        and(
          eq(schema.channelParticipant.channelId, input.channel.id),
          inArray(schema.channelParticipant.externalUserId, ids)
        )
      )
      .limit(1);
    await record(tx, {
      channelId: input.channel.id,
      conversationId: conversation.id,
      participantId: participant?.id ?? null,
      content: input.text,
      externalMessageId: input.externalMessageId,
      source: { kind: utils.CHANNEL_MESSAGE_SOURCE_TEAM, name: 'app' }
    });
    await tx
      .update(schema.channelConversation)
      // A question the bot had open is dropped with it: the customer's
      // next "yes" is meant for the person.
      .set({
        humanAt: handback ? null : now,
        // Written from the phone, not by whoever had taken the chat in the
        // dashboard: it's nobody's there.
        assignedUserId: null,
        assignedAt: null,
        pendingToolConfirmation: null,
        // Given back: the bot's handoff summary is history.
        ...(handback
          ? {
              metadata: sql`(${schema.channelConversation.metadata}::jsonb - ${utils.HANDOFF_METADATA_KEY}::text)::json`
            }
          : {})
      })
      .where(eq(schema.channelConversation.id, conversation.id));
    return { conversationId: conversation.id, handback };
  });
};

/**
 * Takes a comment before its private message is sent. False when it was
 * taken already, when this person was already written to for the same post,
 * or past the channel's daily limit (kept, so the owner sees the limit hit).
 */
export const claimComment = async (
  executor: DbExecutor,
  input: {
    channelId: string;
    commentId: string;
    mediaId: string | null;
    userId: string;
    dailyLimit: number;
    now?: Date;
  }
): Promise<boolean> => {
  const now = input.now ?? new Date();
  const table = schema.channelComment;
  return executor.transaction(async tx => {
    // One at a time per channel, or a burst would count past the limit.
    await tx.execute(
      sql`select pg_advisory_xact_lock(hashtext(${`comments:${input.channelId}`}))`
    );
    if (input.mediaId) {
      const [written] = await tx
        .select({ id: table.id })
        .from(table)
        .where(
          and(
            eq(table.channelId, input.channelId),
            eq(table.externalUserId, input.userId),
            eq(table.externalMediaId, input.mediaId),
            inArray(table.status, ['sending', 'sent'])
          )
        )
        .limit(1);
      if (written) return false;
    }
    const [{ used }] = await tx
      .select({ used: sql<number>`count(*)::int` })
      .from(table)
      .where(
        and(
          eq(table.channelId, input.channelId),
          inArray(table.status, ['sending', 'sent']),
          gt(table.createdAt, new Date(now.getTime() - COMMENT_LIMIT_WINDOW_MS))
        )
      );
    const limited = used >= input.dailyLimit;
    const [row] = await tx
      .insert(table)
      .values({
        channelId: input.channelId,
        externalCommentId: input.commentId,
        externalMediaId: input.mediaId,
        externalUserId: input.userId,
        status: limited ? 'limited' : 'sending'
      })
      .onConflictDoNothing()
      .returning({ id: table.id });
    return !!row && !limited;
  });
};

export const finishComment = async (
  executor: DbExecutor,
  channelId: string,
  commentId: string,
  error: string | null
): Promise<void> => {
  await executor
    .update(schema.channelComment)
    .set({
      status: error === null ? 'sent' : 'failed',
      errorMessage: error
    })
    .where(
      and(
        eq(schema.channelComment.channelId, channelId),
        eq(schema.channelComment.externalCommentId, commentId)
      )
    );
};

/** Whether this person's comment was taken for a private message since. */
export const commentedLately = async (
  executor: DbExecutor,
  channelId: string,
  userId: string,
  since: Date
): Promise<boolean> => {
  const table = schema.channelComment;
  const [row] = await executor
    .select({ id: table.id })
    .from(table)
    .where(
      and(
        eq(table.channelId, channelId),
        eq(table.externalUserId, userId),
        inArray(table.status, ['sending', 'sent']),
        gt(table.createdAt, since)
      )
    )
    .limit(1);
  return !!row;
};

/**
 * A message the customer unsent: its text and file are dropped, so neither
 * the team nor the bot sees them again, and it is marked unsent. An album
 * is saved as one row per photo, all under the message's id. Returns the
 * stored files' keys, for the caller to delete.
 */
export const markMessageUnsent = async (
  executor: DbExecutor,
  input: { channelId: string; customerId: string; mid: string }
): Promise<{ found: boolean; fileKeys: string[] }> => {
  const message = schema.channelMessage;
  const conversation = schema.channelConversation;
  const rows = await executor
    .select({ id: message.id, metadata: message.metadata })
    .from(message)
    .innerJoin(conversation, eq(message.conversationId, conversation.id))
    .where(
      and(
        eq(conversation.channelId, input.channelId),
        eq(conversation.externalConversationId, input.customerId),
        eq(message.role, constants.ROLE_MESSAGE_USER),
        or(
          eq(message.externalMessageId, input.mid),
          sql`starts_with(${message.externalMessageId}, ${`${input.mid}#`})`
        )
      )
    );
  if (rows.length === 0) return { found: false, fileKeys: [] };
  const fileKeys = rows
    .map(row => utils.readChannelFileRecord(row.metadata)?.key)
    .filter((key): key is string => !!key);
  await executor
    .update(message)
    .set({
      content: null,
      metadata: sql`(coalesce(${message.metadata}::jsonb, '{}'::jsonb) - 'file' - 'voiceNote' || jsonb_build_object(${utils.CHANNEL_MESSAGE_UNSENT_KEY}::text, ${new Date().toISOString()}::text))::json`
    })
    .where(
      inArray(
        message.id,
        rows.map(row => row.id)
      )
    );
  return { found: true, fileKeys };
};

/** What a channel's comment-to-DM did in the last 24 hours. */
export const commentStats = async (
  executor: DbExecutor,
  channelId: string,
  now = new Date()
): Promise<{
  sent: number;
  failed: number;
  limited: number;
  lastError: string | null;
}> => {
  const table = schema.channelComment;
  const [row] = await executor
    .select({
      sent: sql<number>`count(*) filter (where ${table.status} = 'sent')::int`,
      failed: sql<number>`count(*) filter (where ${table.status} = 'failed')::int`,
      limited: sql<number>`count(*) filter (where ${table.status} = 'limited')::int`,
      lastError: sql<
        string | null
      >`(array_agg(${table.errorMessage} order by ${table.createdAt} desc) filter (where ${table.status} = 'failed'))[1]`
    })
    .from(table)
    .where(
      and(
        eq(table.channelId, channelId),
        gt(table.createdAt, new Date(now.getTime() - COMMENT_LIMIT_WINDOW_MS))
      )
    );
  return row;
};

/** Forgets comments Meta no longer allows a private reply to. */
export const pruneComments = async (
  executor: DbExecutor,
  now = new Date()
): Promise<void> => {
  await executor
    .delete(schema.channelComment)
    .where(
      lt(
        schema.channelComment.createdAt,
        new Date(now.getTime() - COMMENT_KEPT_MS)
      )
    );
};

/**
 * The private message someone got for their comment, put in their chat: the
 * bot knows what was sent when they answer, and its echo isn't taken for a
 * person's reply. Who has the chat doesn't change.
 */
export const recordCommentMessage = async (
  executor: DbExecutor,
  input: {
    channelId: string;
    externalConversationId: string;
    title: string;
    externalMessageId: string;
    text: string;
    commentId: string;
    commentText: string;
  }
): Promise<void> => {
  await executor.transaction(async tx => {
    await lockConversation(tx, input.channelId, input.externalConversationId);
    const conversation = await openConversation(
      tx,
      input.channelId,
      [input.externalConversationId],
      input.title
    );
    const [participant] = await tx
      .select({ id: schema.channelParticipant.id })
      .from(schema.channelParticipant)
      .where(
        and(
          eq(schema.channelParticipant.channelId, input.channelId),
          eq(
            schema.channelParticipant.externalUserId,
            input.externalConversationId
          )
        )
      )
      .limit(1);
    await record(tx, {
      channelId: input.channelId,
      conversationId: conversation.id,
      participantId: participant?.id ?? null,
      content: input.text,
      externalMessageId: input.externalMessageId,
      source: {
        kind: utils.CHANNEL_MESSAGE_SOURCE_COMMENT,
        name: input.commentId
      },
      commentText: input.commentText
    });
  });
};

// The chat under the first of `ids` it is stored as, or a new one under the
// first of them.
const openConversation = async (
  executor: DbExecutor,
  channelId: string,
  ids: string[],
  title: string
) => {
  const [existing] = await executor
    .select({ id: schema.channelConversation.id })
    .from(schema.channelConversation)
    .where(
      and(
        eq(schema.channelConversation.channelId, channelId),
        inArray(schema.channelConversation.externalConversationId, ids)
      )
    )
    .limit(1);
  if (existing) return existing;
  const [created] = await executor
    .insert(schema.channelConversation)
    .values({
      channelId,
      externalConversationId: ids[0],
      title,
      scope: constants.CHANNEL_CONVERSATION_SCOPE_PRIVATE
    })
    .returning({ id: schema.channelConversation.id });
  await executor
    .update(schema.channel)
    .set({
      conversationCount: sql`(${schema.channel.conversationCount}::int + 1)::int`
    })
    .where(eq(schema.channel.id, channelId));
  return created;
};

type TemplateRow = typeof schema.channelWhatsappTemplate.$inferSelect;

const findTemplate = async (
  executor: DbExecutor,
  channelId: string,
  name: string,
  language: string
): Promise<TemplateRow | undefined> => {
  const [row] = await executor
    .select()
    .from(schema.channelWhatsappTemplate)
    .where(
      and(
        eq(schema.channelWhatsappTemplate.channelId, channelId),
        eq(schema.channelWhatsappTemplate.name, name),
        eq(schema.channelWhatsappTemplate.language, language)
      )
    )
    .limit(1);
  return row;
};

// Meta is read at most this often per channel for sends, whether the last
// read worked or not: a misspelled name in a busy trigger, or a token that
// can't read templates, would otherwise call Meta on every row.
const TEMPLATE_RESYNC_MS = 5 * 60 * 1000;

/**
 * The template, checked against what Meta last said about it. Refused only
 * when Ganju knows: Meta's status isn't approved, the list was read and it
 * isn't there, or Ganju can't fill it. Null when the list can't be read (a
 * token without whatsapp_business_management, no business account known):
 * then the template goes to Meta as given and Meta decides. A stored one
 * that isn't approved is read again once it's 5 minutes old, in case Meta
 * approved it and no webhook said so.
 */
const checkedTemplate = async (
  executor: DbExecutor,
  channel: ChannelRow,
  credentials: Credentials,
  template: ChannelTemplate,
  now: Date
): Promise<TemplateRow | null> => {
  let row = await findTemplate(
    executor,
    channel.id,
    template.name,
    template.language
  );
  const canRead =
    !!credentials.businessAccountId &&
    !!credentials.accessToken &&
    !!credentials.phoneNumberId;
  if (!canRead) return row ?? null;
  const stale =
    !row ||
    (row.status !== utils.WHATSAPP_TEMPLATE_STATUS_APPROVED &&
      now.getTime() - new Date(row.syncedAt).getTime() >= TEMPLATE_RESYNC_MS);
  let readOk: boolean;
  const last = lastTemplatesRead(channel.metadata);
  if (
    stale &&
    !(last && now.getTime() - new Date(last.at).getTime() < TEMPLATE_RESYNC_MS)
  ) {
    try {
      await syncWhatsappTemplates(executor, channel.id, {
        accessToken: credentials.accessToken!,
        phoneNumberId: credentials.phoneNumberId!,
        businessAccountId: credentials.businessAccountId
      });
      readOk = true;
    } catch (error) {
      console.error(
        'whatsapp-template-sync-failed',
        channel.id,
        error instanceof Error ? error.message : String(error)
      );
      readOk = false;
    }
    row = await findTemplate(
      executor,
      channel.id,
      template.name,
      template.language
    );
  } else {
    // Not read now: the stored row, or the last read's answer, decides.
    readOk = last ? last.ok : !!row;
  }
  // Missing from a list Ganju couldn't read: Meta decides.
  if (!row && !readOk) return null;
  const label = `The WhatsApp template ${template.name} (${template.language})`;
  if (!row) {
    throw new ChannelSendError(
      `${label} isn't on this channel's WhatsApp Business account. Create it in the channel's Message templates, or check its name and language.`,
      409
    );
  }
  if (row.status !== utils.WHATSAPP_TEMPLATE_STATUS_APPROVED) {
    const status = row.status.toLowerCase().replace(/_/g, ' ');
    const why =
      row.status === 'PENDING'
        ? "is still in Meta's review"
        : row.status === 'REJECTED'
          ? `was rejected by Meta${row.rejectedReason ? ` (${row.rejectedReason})` : ''}`
          : `is ${status} by Meta${row.rejectedReason ? ` (${row.rejectedReason})` : ''}`;
    throw new ChannelSendError(
      `${label} ${why}; only approved templates can be sent.`,
      409
    );
  }
  if (!utils.whatsappTemplateSendable(row.components)) {
    throw new ChannelSendError(
      `${label} has a header variable or a button that takes a value; Ganju only fills the message's variables and a header's file. Make a version without them.`,
      409
    );
  }
  return row;
};

/**
 * The approved WhatsApp templates on a project's channels that Ganju can
 * send, for ctx.channels.templates(). Read from the cache the dashboard and the hourly
 * sync keep.
 */
export const listApprovedTemplates = async (
  executor: DbExecutor,
  artifactId: string
) => {
  const rows = await executor
    .select({ template: schema.channelWhatsappTemplate })
    .from(schema.channelWhatsappTemplate)
    .innerJoin(
      schema.channel,
      eq(schema.channel.id, schema.channelWhatsappTemplate.channelId)
    )
    .where(
      and(
        eq(schema.channel.artifactId, artifactId),
        eq(
          schema.channelWhatsappTemplate.status,
          utils.WHATSAPP_TEMPLATE_STATUS_APPROVED
        )
      )
    );
  // Only the ones Ganju can fill: header variables and buttons with values
  // would be refused by Meta.
  return rows
    .filter(({ template }) =>
      utils.whatsappTemplateSendable(template.components)
    )
    .map(({ template }) => {
      const content = utils.whatsappTemplateContent(template.components);
      const labels = Array.isArray(template.variableLabels)
        ? (template.variableLabels as unknown[]).map(l => String(l ?? ''))
        : [];
      return {
        channelId: template.channelId,
        name: template.name,
        language: template.language,
        category: template.category,
        text: content.body,
        // 'image', 'video' or 'document': sent with "media", or with the file
        // it was made with when `headerFile` is true.
        header:
          content.headerFormat && content.headerFormat !== 'TEXT'
            ? content.headerFormat.toLowerCase()
            : null,
        headerFile: !!template.headerResourceId,
        variables: Array.from(
          { length: utils.whatsappTemplateVariableCount(content.body) },
          (_, i) => ({
            n: i + 1,
            label: labels[i] || null,
            example: content.examples[i] ?? null
          })
        )
      };
    });
};

/**
 * A customer stops promotions, or takes them back. Matched on every spelling
 * of the id the platform gives (a WhatsApp number's variants). Returns the
 * participants changed: none when it already was so.
 */
export const setMarketingOptOut = async (
  executor: DbExecutor,
  input: {
    channelId: string;
    externalUserIds: string[];
    optedOut: boolean;
    now?: Date;
  }
): Promise<string[]> => {
  const table = schema.channelParticipant;
  const rows = await executor
    .update(table)
    .set({
      marketingOptOutAt: input.optedOut ? (input.now ?? new Date()) : null
    })
    .where(
      and(
        eq(table.channelId, input.channelId),
        inArray(table.externalUserId, input.externalUserIds),
        input.optedOut
          ? sql`${table.marketingOptOutAt} is null`
          : sql`${table.marketingOptOutAt} is not null`
      )
    )
    .returning({ id: table.id });
  return rows.map(row => row.id);
};

// What a caption holds on each platform; longer text goes as its own
// message after the file.
const CAPTION_MAX: Record<string, number> = {
  [constants.CHANNEL_PLATFORM_WHATSAPP]: 1024,
  [constants.CHANNEL_PLATFORM_TELEGRAM]: 1024,
  [constants.CHANNEL_PLATFORM_DISCORD]: constants.DISCORD_MESSAGE_LIMIT,
  [constants.CHANNEL_PLATFORM_SLACK]: 4000,
  // A file on Instagram or Messenger carries no caption: the text follows it.
  [constants.CHANNEL_PLATFORM_INSTAGRAM]: 0,
  [constants.CHANNEL_PLATFORM_MESSENGER]: 0
};

const mediaFile = async (
  executor: DbExecutor,
  artifactId: string,
  media: ChannelMedia
): Promise<ChannelMediaFile> => {
  if (!media.resourceId && !media.uri) {
    throw new ChannelSendError(
      '"media" names a file by "resourceId" or "uri".'
    );
  }
  const table = schema.artifactResource;
  const [row] = await executor
    .select()
    .from(table)
    .where(
      and(
        eq(table.artifactId, artifactId),
        media.resourceId
          ? eq(table.id, media.resourceId)
          : eq(table.uri, media.uri!)
      )
    )
    .limit(1);
  const name = media.uri ?? media.resourceId;
  if (!row) {
    throw new ChannelSendError(
      `There is no file ${name} in this project's Knowledge.`,
      404
    );
  }
  if (!row.fileKey) {
    throw new ChannelSendError(
      `${row.title} isn't an uploaded file, so it can't be sent as one.`,
      409
    );
  }
  return {
    id: row.id,
    title: row.title,
    mimeType: row.mimeType,
    fileKey: row.fileKey,
    fileName: row.fileName,
    size: row.size
  };
};

const mediaError = (error: unknown) =>
  error instanceof utils.ChannelMediaError
    ? new ChannelSendError(error.message, error.final ? 409 : 502)
    : error;

const whatsappMediaObject = async (
  sender: ChannelMediaSender,
  credentials: Credentials,
  file: ChannelMediaFile,
  caption?: string
) => {
  const kind = utils.channelMediaKind(file.mimeType);
  const id = await sender
    .whatsappMediaId(
      {
        accessToken: credentials.accessToken!,
        phoneNumberId: credentials.phoneNumberId!
      },
      file
    )
    .catch(error => {
      throw mediaError(error);
    });
  return {
    kind,
    object: {
      id,
      ...(kind === 'document' ? { filename: file.fileName || file.title } : {}),
      ...(caption ? { caption } : {})
    }
  };
};

// The file in the chat, with the text as its caption when it fits and
// after it when it doesn't. The platform's id of the last message.
const sendMedia = async (
  channel: ChannelRow,
  credentials: Credentials,
  sender: ChannelMediaSender,
  chatId: string,
  file: ChannelMediaFile,
  text: string | null
): Promise<string> => {
  if (channel.platform === constants.CHANNEL_PLATFORM_TEST) return '';
  const fits = !!text && text.length <= (CAPTION_MAX[channel.platform] ?? 0);
  const caption = fits ? text! : undefined;
  let id: string;
  if (channel.platform === constants.CHANNEL_PLATFORM_WHATSAPP) {
    const media = await whatsappMediaObject(sender, credentials, file, caption);
    id = await postWhatsapp(credentials, {
      messaging_product: 'whatsapp',
      recipient_type: 'individual',
      ...utils.whatsappRecipient(chatId),
      type: media.kind,
      [media.kind]: media.object
    });
  } else if (
    channel.platform === constants.CHANNEL_PLATFORM_TELEGRAM ||
    channel.platform === constants.CHANNEL_PLATFORM_DISCORD ||
    channel.platform === constants.CHANNEL_PLATFORM_SLACK
  ) {
    id = await sender
      .send(
        {
          platform: channel.platform,
          botToken: credentials.botToken ?? '',
          chatId,
          caption
        },
        file
      )
      .catch(error => {
        throw mediaError(error);
      });
  } else if (channel.platform === constants.CHANNEL_PLATFORM_INSTAGRAM) {
    const type = instagramAttachmentType(file.mimeType);
    const url = await sender.fileLink(file).catch(error => {
      throw mediaError(error);
    });
    id = await postInstagram(credentials, {
      recipient: { id: chatId },
      message: { attachment: { type, payload: { url } } }
    });
  } else if (channel.platform === constants.CHANNEL_PLATFORM_MESSENGER) {
    const url = await sender.fileLink(file).catch(error => {
      throw mediaError(error);
    });
    id = await postMessenger(credentials, {
      recipient: { id: chatId },
      message: {
        attachment: {
          type: messengerAttachmentType(file.mimeType),
          payload: { url, is_reusable: false }
        }
      }
    });
  } else {
    throw new ChannelSendError(
      `Ganju can't send files on ${channel.platform} channels.`
    );
  }
  if (text && !fits) id = await sendText(channel, credentials, chatId, text);
  return id;
};

const notLimitNotice = sql`(${schema.channelMessage.metadata}->>${utils.PARTICIPANT_LIMIT_METADATA_KEY}) is null`;
// An owner's test sends go to their own chat, what the team wrote isn't the
// bot's, and a reply a person got ahead of was never sent: none uses up the
// limit.
const countsTowardLimit = sql`(${schema.channelMessage.metadata}->>${CHANNEL_MESSAGE_SOURCE_KEY}) is distinct from ${CHANNEL_MESSAGE_SOURCE_TRIGGER_TEST} and (${schema.channelMessage.metadata}->>${CHANNEL_MESSAGE_SOURCE_KEY}) is distinct from ${CHANNEL_MESSAGE_SOURCE_BROADCAST} and (${schema.channelMessage.metadata}->>${CHANNEL_MESSAGE_SOURCE_KEY}) is distinct from ${utils.CHANNEL_MESSAGE_SOURCE_COMMENT} and (${schema.channelMessage.metadata}->>${CHANNEL_MESSAGE_SOURCE_KEY}) is distinct from ${utils.CHANNEL_MESSAGE_SOURCE_TEAM} and (${schema.channelMessage.metadata}->>'notSent') is null`;

/**
 * Messages a customer the bot has spoken with, in their private chat. On
 * WhatsApp, outside the 24 hours after their last message only an approved
 * template may go out: `template` is sent then, and without one the send
 * fails saying so. With both, Ganju picks per customer, unless `prefer` is
 * 'template': then the template goes out inside the window too. The
 * channel's daily limit per customer applies.
 */
export const sendToParticipant = async (
  executor: DbExecutor,
  input: {
    artifactId: string;
    encryptionKey: string;
    participantId: string;
    // The private chat to send in; their latest one when not given.
    conversationId?: string;
    text?: string | null;
    template?: ChannelTemplate | null;
    // A file sent with the text, or as the header of a WhatsApp template.
    media?: ChannelMedia | null;
    // How files go out; needed only with `media` or a template whose header
    // is a file.
    mediaSender?: ChannelMediaSender;
    prefer?: 'template';
    source: ChannelMessageSource;
    now?: Date;
  }
): Promise<ChannelSendResult> => {
  const now = input.now ?? new Date();
  // A person on the team answering: not the bot, so the bot's daily limit
  // and a paused channel don't stop it.
  const byPerson = input.source.kind === utils.CHANNEL_MESSAGE_SOURCE_TEAM;
  const [found] = await executor
    .select({ participant: schema.channelParticipant, channel: schema.channel })
    .from(schema.channelParticipant)
    .innerJoin(
      schema.channel,
      eq(schema.channel.id, schema.channelParticipant.channelId)
    )
    .where(
      and(
        eq(schema.channelParticipant.id, input.participantId),
        eq(schema.channel.artifactId, input.artifactId)
      )
    )
    .limit(1);
  if (!found) {
    throw new ChannelSendError(
      `There is no customer ${input.participantId} on this project's channels.`,
      404
    );
  }
  const { participant } = found;
  const channel = await loadChannel(
    executor,
    input.artifactId,
    found.channel.id,
    byPerson
  );
  if (!input.text && !input.template && !input.media) {
    throw new ChannelSendError(
      'A message needs "text", a "template" or "media".'
    );
  }
  const text = input.text ? cleanText(input.text) : null;
  if (input.media && !input.mediaSender) {
    throw new ChannelSendError("Files can't be sent from here.");
  }
  const file = input.media
    ? await mediaFile(executor, input.artifactId, input.media)
    : null;

  // Their private chat: the latest one they wrote in.
  const [conversation] = await executor
    .select({
      id: schema.channelConversation.id,
      externalConversationId: schema.channelConversation.externalConversationId
    })
    .from(schema.channelMessage)
    .innerJoin(
      schema.channelConversation,
      eq(schema.channelConversation.id, schema.channelMessage.conversationId)
    )
    .where(
      and(
        eq(schema.channelMessage.participantId, participant.id),
        eq(schema.channelMessage.role, constants.ROLE_MESSAGE_USER),
        eq(
          schema.channelConversation.scope,
          constants.CHANNEL_CONVERSATION_SCOPE_PRIVATE
        ),
        ...(input.conversationId
          ? [eq(schema.channelConversation.id, input.conversationId)]
          : [])
      )
    )
    .orderBy(desc(schema.channelMessage.createdAt))
    .limit(1);
  if (!conversation) {
    throw new ChannelSendError(
      'This customer has never written to the bot privately, so there is no chat to message them in.',
      409
    );
  }

  const limit = utils.resolveParticipantDailyLimit(channel.config);
  if (
    limit !== null &&
    !byPerson &&
    input.source.kind !== CHANNEL_MESSAGE_SOURCE_BROADCAST
  ) {
    const [usage] = await executor
      .select({ n: sql<number>`count(*)::int` })
      .from(schema.channelMessage)
      .where(
        and(
          eq(schema.channelMessage.participantId, participant.id),
          eq(schema.channelMessage.role, constants.ROLE_MESSAGE_ASSISTANT),
          notLimitNotice,
          countsTowardLimit,
          gt(
            schema.channelMessage.createdAt,
            new Date(now.getTime() - utils.PARTICIPANT_DAILY_LIMIT_WINDOW_MS)
          )
        )
      );
    if ((usage?.n ?? 0) >= limit) {
      throw new ChannelSendError(
        `This customer already got the channel's ${limit} messages for the last 24 hours.`,
        429
      );
    }
  }

  let useTemplate = false;
  if (channel.platform === constants.CHANNEL_PLATFORM_WHATSAPP) {
    const [last] = await executor
      .select({ at: schema.channelMessage.createdAt })
      .from(schema.channelMessage)
      .where(
        and(
          eq(schema.channelMessage.participantId, participant.id),
          eq(schema.channelMessage.role, constants.ROLE_MESSAGE_USER)
        )
      )
      .orderBy(desc(schema.channelMessage.createdAt))
      .limit(1);
    const inside =
      !!last &&
      now.getTime() - new Date(last.at).getTime() < WHATSAPP_WINDOW_MS;
    if (!inside) {
      if (!input.template) {
        throw new ChannelSendError(
          "Outside WhatsApp's 24-hour window (this customer last wrote more than 24 hours ago); use an approved template.",
          409
        );
      }
      useTemplate = true;
    } else if (
      (!text && !file) ||
      (input.prefer === 'template' && input.template)
    ) {
      useTemplate = true;
    }
  } else if (!text && !file) {
    throw new ChannelSendError(
      `Templates are for WhatsApp; ${channel.platform} takes "text" or "media".`
    );
  } else if (
    channel.platform === constants.CHANNEL_PLATFORM_INSTAGRAM ||
    channel.platform === constants.CHANNEL_PLATFORM_MESSENGER
  ) {
    // No templates here: outside the window nothing can go out.
    const [last] = await executor
      .select({ at: schema.channelMessage.createdAt })
      .from(schema.channelMessage)
      .where(
        and(
          eq(schema.channelMessage.participantId, participant.id),
          eq(schema.channelMessage.role, constants.ROLE_MESSAGE_USER)
        )
      )
      .orderBy(desc(schema.channelMessage.createdAt))
      .limit(1);
    if (
      !last ||
      now.getTime() - new Date(last.at).getTime() >= WHATSAPP_WINDOW_MS
    ) {
      throw new ChannelSendError(
        `Outside ${channel.platform === constants.CHANNEL_PLATFORM_MESSENGER ? 'Messenger' : 'Instagram'}'s 24-hour window (this customer last wrote more than 24 hours ago), and it has no templates.`,
        409
      );
    }
  }

  const credentials = credentialsOf(channel, input.encryptionKey);
  const chatId = conversation.externalConversationId;
  let externalId: string;
  let content: string;
  let sentFile: ChannelMediaFile | null = null;
  if (useTemplate) {
    const template = input.template!;
    const known = await checkedTemplate(
      executor,
      channel,
      credentials,
      template,
      now
    );
    // Only Marketing: an order update still reaches someone who stopped
    // promotions.
    if (participant.marketingOptOutAt && known?.category === 'MARKETING') {
      throw new ChannelSendError(
        'This customer asked to stop promotions, so Marketing templates no longer go to them.',
        409
      );
    }
    const body = known
      ? utils.whatsappTemplateContent(known.components).body
      : '';
    const expected = utils.whatsappTemplateVariableCount(body);
    const params = (template.params ?? []).map(
      utils.cleanWhatsappTemplateParam
    );
    // Only a template Ganju has read can be counted; Meta checks the rest.
    if (known && params.length !== expected) {
      throw new ChannelSendError(
        `The WhatsApp template ${template.name} has ${expected} ${expected === 1 ? 'variable' : 'variables'}; ${params.length} ${params.length === 1 ? 'value was' : 'values were'} given.`
      );
    }
    // A media header takes the file given, or the one it was made with.
    const headerFormat = known
      ? utils.whatsappTemplateMediaHeader(known.components)
      : file
        ? (utils.channelMediaKind(file.mimeType).toUpperCase() as
            'IMAGE' | 'VIDEO' | 'DOCUMENT')
        : null;
    const label = `The WhatsApp template ${template.name}`;
    if (headerFormat) {
      sentFile =
        file ??
        (known?.headerResourceId
          ? await mediaFile(executor, input.artifactId, {
              resourceId: known.headerResourceId
            }).catch(() => null)
          : null);
      if (!sentFile) {
        throw new ChannelSendError(
          `${label} takes a file in its header (${headerFormat.toLowerCase()}); send it with "media".`
        );
      }
      if (
        utils.channelMediaKind(sentFile.mimeType) !== headerFormat.toLowerCase()
      ) {
        throw new ChannelSendError(
          `${label} takes a file in its header (${headerFormat.toLowerCase()}), and ${sentFile.title} isn't of that kind.`
        );
      }
      if (!input.mediaSender) {
        throw new ChannelSendError("Files can't be sent from here.");
      }
    } else if (file) {
      throw new ChannelSendError(
        `${label} has no image, video or document header, so the file can't go with it. Make a template with one.`
      );
    }
    const header = sentFile
      ? await whatsappMediaObject(input.mediaSender!, credentials, sentFile)
      : null;
    const components = [
      ...(header
        ? [
            {
              type: 'header',
              parameters: [{ type: header.kind, [header.kind]: header.object }]
            }
          ]
        : []),
      ...(params.length
        ? [
            {
              type: 'body',
              parameters: params.map(text => ({ type: 'text', text }))
            }
          ]
        : [])
    ];
    externalId = await watchSend(executor, channel, () =>
      postWhatsapp(credentials, {
        messaging_product: 'whatsapp',
        recipient_type: 'individual',
        ...utils.whatsappRecipient(chatId),
        type: 'template',
        template: {
          name: template.name,
          language: { code: template.language },
          ...(components.length ? { components } : {})
        }
      })
    );
    // What the customer read, so the bot's next turn knows.
    content = body
      ? utils.fillWhatsappTemplate(body, params)
      : `[template ${template.name}${params.length ? `: ${params.join(' · ')}` : ''}]`;
  } else if (file) {
    externalId = await watchSend(executor, channel, () =>
      sendMedia(channel, credentials, input.mediaSender!, chatId, file, text)
    );
    sentFile = file;
    content = text ?? '';
  } else {
    externalId = await watchSend(executor, channel, () =>
      sendText(channel, credentials, chatId, text!)
    );
    content = text!;
  }
  if (sentFile) {
    const note = utils.channelMediaNote(
      utils.channelMediaKind(sentFile.mimeType),
      sentFile.title
    );
    content = content ? `${note}\n${content}` : note;
  }
  const messageId = await record(executor, {
    channelId: channel.id,
    conversationId: conversation.id,
    participantId: participant.id,
    content,
    externalMessageId: externalId,
    source: input.source,
    ...(useTemplate ? { template: input.template! } : {})
  });
  return {
    messageId,
    conversationId: conversation.id,
    channelId: channel.id,
    platform: channel.platform,
    sent: useTemplate ? 'template' : 'text',
    ...(sentFile ? { file: sentFile.title } : {})
  };
};

/**
 * A person on the team answers a customer's private chat from the dashboard:
 * sent like a function's message (a template outside WhatsApp's window),
 * recorded as the team's with the member's name, and the chat passes to a
 * person so the bot doesn't answer over them.
 */
export const replyAsPerson = async (
  executor: DbExecutor,
  input: {
    artifactId: string;
    channelId: string;
    encryptionKey: string;
    conversationId: string;
    member: { id: string; name: string };
    text?: string | null;
    template?: ChannelTemplate | null;
    mediaSender?: ChannelMediaSender;
    now?: Date;
  }
): Promise<ChannelSendResult> => {
  const [conversation] = await executor
    .select({
      scope: schema.channelConversation.scope,
      humanAt: schema.channelConversation.humanAt,
      participantId: schema.channelMessage.participantId
    })
    .from(schema.channelConversation)
    .innerJoin(
      schema.channel,
      eq(schema.channel.id, schema.channelConversation.channelId)
    )
    .leftJoin(
      schema.channelMessage,
      and(
        eq(schema.channelMessage.conversationId, schema.channelConversation.id),
        eq(schema.channelMessage.role, constants.ROLE_MESSAGE_USER)
      )
    )
    .where(
      and(
        eq(schema.channelConversation.id, input.conversationId),
        eq(schema.channelConversation.channelId, input.channelId),
        eq(schema.channel.artifactId, input.artifactId)
      )
    )
    .orderBy(desc(schema.channelMessage.createdAt))
    .limit(1);
  if (!conversation) {
    throw new ChannelSendError(
      'There is no such conversation in this project.',
      404
    );
  }
  if (conversation.scope !== constants.CHANNEL_CONVERSATION_SCOPE_PRIVATE) {
    throw new ChannelSendError(
      'Answering from Ganju works in private chats only for now.',
      409
    );
  }
  if (!conversation.participantId) {
    throw new ChannelSendError(
      "This customer hasn't written yet, so there is no chat to answer.",
      409
    );
  }
  // The chat is the person's before the message leaves, so a bot turn that
  // is finishing sees it and doesn't answer on top. Put back if the send
  // fails.
  await executor
    .update(schema.channelConversation)
    .set({ humanAt: input.now ?? new Date(), pendingToolConfirmation: null })
    .where(eq(schema.channelConversation.id, input.conversationId));
  try {
    return await sendToParticipant(executor, {
      artifactId: input.artifactId,
      encryptionKey: input.encryptionKey,
      participantId: conversation.participantId,
      conversationId: input.conversationId,
      text: input.text,
      template: input.template,
      mediaSender: input.mediaSender,
      source: {
        kind: utils.CHANNEL_MESSAGE_SOURCE_TEAM,
        name: 'inbox',
        member: input.member
      },
      now: input.now
    });
  } catch (error) {
    await executor
      .update(schema.channelConversation)
      .set({ humanAt: conversation.humanAt })
      .where(eq(schema.channelConversation.id, input.conversationId))
      .catch(() => undefined);
    throw error;
  }
};

// Customer, summary, link: with the template's own text, under Meta's limit.
const ALERT_PARAM_MAX = [60, 500, 300];

/**
 * Tells a person on the team, on their own WhatsApp, that the bot handed a
 * chat over. Free text when they wrote to the business number in the last
 * 24 hours; otherwise the approved alert template in their language (or any
 * approved one). Not recorded: it isn't a conversation with a customer.
 */
export const sendHandoffAlert = async (
  executor: DbExecutor,
  input: {
    channelId: string;
    encryptionKey: string;
    to: string;
    text: string;
    // The template's {{1}} customer, {{2}} summary, {{3}} link.
    params: [string, string, string];
    now?: Date;
  }
): Promise<'text' | 'template' | 'no_template'> => {
  const now = input.now ?? new Date();
  const [channel] = await executor
    .select()
    .from(schema.channel)
    .where(eq(schema.channel.id, input.channelId))
    .limit(1);
  if (!channel || channel.platform !== constants.CHANNEL_PLATFORM_WHATSAPP) {
    throw new ChannelSendError('Alerts go out on a WhatsApp channel.', 409);
  }
  const credentials = credentialsOf(channel, input.encryptionKey);
  const [last] = await executor
    .select({ at: schema.channelMessage.createdAt })
    .from(schema.channelMessage)
    .innerJoin(
      schema.channelParticipant,
      eq(schema.channelParticipant.id, schema.channelMessage.participantId)
    )
    .where(
      and(
        eq(schema.channelParticipant.channelId, channel.id),
        inArray(
          schema.channelParticipant.externalUserId,
          utils.whatsappIdVariants(input.to)
        ),
        eq(schema.channelMessage.role, constants.ROLE_MESSAGE_USER)
      )
    )
    .orderBy(desc(schema.channelMessage.createdAt))
    .limit(1);
  if (
    last &&
    now.getTime() - new Date(last.at).getTime() < WHATSAPP_WINDOW_MS
  ) {
    await watchSend(executor, channel, () =>
      sendText(channel, credentials, input.to, cleanText(input.text))
    );
    return 'text';
  }

  const approved = await executor
    .select({ language: schema.channelWhatsappTemplate.language })
    .from(schema.channelWhatsappTemplate)
    .where(
      and(
        eq(schema.channelWhatsappTemplate.channelId, channel.id),
        eq(
          schema.channelWhatsappTemplate.name,
          utils.HANDOFF_ALERT_TEMPLATE_NAME
        ),
        eq(
          schema.channelWhatsappTemplate.status,
          utils.WHATSAPP_TEMPLATE_STATUS_APPROVED
        )
      )
    );
  if (approved.length === 0) return 'no_template';
  const wanted = utils.languageFromPhoneNumber(input.to);
  const language =
    approved.find(row => row.language.startsWith(wanted ?? ''))?.language ??
    approved[0].language;
  await watchSend(executor, channel, () =>
    postWhatsapp(credentials, {
      messaging_product: 'whatsapp',
      recipient_type: 'individual',
      ...utils.whatsappRecipient(input.to),
      type: 'template',
      template: {
        name: utils.HANDOFF_ALERT_TEMPLATE_NAME,
        language: { code: language },
        components: [
          {
            type: 'body',
            // Meta refuses a filled body past 1,024 characters.
            parameters: input.params.map((text, i) => ({
              type: 'text',
              text: utils
                .cleanWhatsappTemplateParam(text)
                .slice(0, ALERT_PARAM_MAX[i])
            }))
          }
        ]
      }
    })
  );
  return 'template';
};

/**
 * Posts to a chat on one of the project's channels: a Telegram group, a
 * Slack or Discord channel the bot is in. Recorded on that chat's
 * conversation when the bot has one.
 */
export const postToChat = async (
  executor: DbExecutor,
  input: {
    artifactId: string;
    encryptionKey: string;
    channelId: string;
    chatId: string;
    text: string;
    source: ChannelMessageSource;
  }
): Promise<ChannelSendResult> => {
  const channel = await loadChannel(
    executor,
    input.artifactId,
    input.channelId
  );
  const text = cleanText(input.text);
  const chatId = String(input.chatId ?? '').trim();
  if (!chatId) throw new ChannelSendError('A post needs "chatId".');
  if (channel.platform === constants.CHANNEL_PLATFORM_WHATSAPP) {
    throw new ChannelSendError(
      'WhatsApp has no group chats for bots; message a customer with send().'
    );
  }
  if (
    channel.platform === constants.CHANNEL_PLATFORM_INSTAGRAM ||
    channel.platform === constants.CHANNEL_PLATFORM_MESSENGER
  ) {
    throw new ChannelSendError(
      `${channel.platform === constants.CHANNEL_PLATFORM_MESSENGER ? 'Messenger' : 'Instagram'} has no group chats for bots; message a customer with send().`
    );
  }
  const credentials = credentialsOf(channel, input.encryptionKey);
  const externalId = await watchSend(executor, channel, () =>
    sendText(channel, credentials, chatId, text)
  );
  const [conversation] = await executor
    .select({ id: schema.channelConversation.id })
    .from(schema.channelConversation)
    .where(
      and(
        eq(schema.channelConversation.channelId, channel.id),
        eq(schema.channelConversation.externalConversationId, chatId)
      )
    )
    .limit(1);
  const messageId = conversation
    ? await record(executor, {
        channelId: channel.id,
        conversationId: conversation.id,
        participantId: null,
        content: text,
        externalMessageId: externalId,
        source: input.source
      })
    : '';
  return {
    messageId,
    conversationId: conversation?.id ?? '',
    channelId: channel.id,
    platform: channel.platform,
    sent: 'text'
  };
};
