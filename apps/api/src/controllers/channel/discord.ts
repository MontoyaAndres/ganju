import { Context } from 'hono';
import { and, eq } from 'drizzle-orm';
import { db, utils as dbUtils } from '@ganju/db';
import { utils } from '@ganju/utils';
import type {
  ChannelNotifier,
  SourceButton,
  DiscordSendRequest,
  DiscordSendRemoteResourceRequest
} from '@ganju/utils';
import { getResourceHandler } from '@ganju/containers';

import { hasOpenConfirmation, runChannelTurn } from './runner';
import { replyLanguage } from './language';
import { resolveSlashPrompt } from './slashPrompt';
import { bufferChannelMessage, toRunUserMessages } from './debounce';
import { fetchVoiceNoteAudio } from './voiceNotes';
import { markdownToDiscord } from '../../utils';
import { startChannelLink } from './link';
import { addOutcome, afterBotReply } from './health';
import type { ChannelSendOutcome } from './health';

import type { ChannelAttachment, RunUserMessage } from './runner';
import type { ParsedSlashCommand } from './slashPrompt';
import type { VoiceNoteDownload } from './voiceNotes';
import type {
  BufferedChannelMessage,
  BufferedVoiceNote,
  BufferedChannelFile,
  ChannelBufferEnvelope
} from '@ganju/utils';
import type { AppEnv, Bindings } from '../../types';

const DISCORD_BASE = utils.constants.DISCORD_API_BASE;

export interface DiscordBotInfo {
  // The bot's user id — what `<@…>` mentions resolve to (mention stripping +
  // self-message detection) and the key for duplicate-connection detection.
  id: string;
  username?: string;
  globalName?: string | null;
  discriminator?: string;
  applicationId?: string;
}

interface DiscordCredentials {
  botToken: string;
  applicationId: string;
  publicKey: string;
}

const loadCredentials = (
  c: Context<AppEnv>,
  encrypted: string
): DiscordCredentials => {
  const encryptionKey = utils.getCredentialEncryptionKey(c);
  return JSON.parse(
    utils.decryptString(encrypted, encryptionKey)
  ) as DiscordCredentials;
};

// Guild messages map to the channel scope; DMs / group DMs are private.
const scopeForDiscord = (isDm: boolean): string =>
  isDm
    ? utils.constants.CHANNEL_CONVERSATION_SCOPE_PRIVATE
    : utils.constants.CHANNEL_CONVERSATION_SCOPE_CHANNEL;

// Strip a leading/embedded `<@ID>` or `<@!ID>` bot mention (Discord's wire form).
const stripBotMention = (text: string, botUserId?: string | null): string => {
  if (!botUserId) return text.trim();
  const pattern = new RegExp(`<@!?${botUserId}>`, 'g');
  return text.replace(pattern, '').replace(/\s+/g, ' ').trim();
};

// Parse a leading `/word args` out of plain message text (the Gateway path).
// Native slash commands arrive as interactions instead; this mirrors Slack's
// text fallback for a user who simply types `/link` (or a prompt name).
const parseSlashCommandText = (text: string): ParsedSlashCommand | null => {
  const trimmed = text.trim();
  if (!trimmed.startsWith('/')) return null;
  const match = trimmed.match(/^\/([a-zA-Z0-9_-]+)(?:\s+([\s\S]*))?$/);
  if (!match) return null;
  return {
    name: match[1].toLowerCase(),
    trailingText: (match[2] || '').trim()
  };
};

const chunkMessage = (text: string): string[] => {
  if (!text) return ['...'];
  const limit = utils.constants.DISCORD_MESSAGE_LIMIT;
  if (text.length <= limit) return [text];

  const chunks: string[] = [];
  let remaining = text;
  while (remaining.length > limit) {
    let cut = remaining.lastIndexOf('\n\n', limit);
    if (cut < limit / 2) cut = remaining.lastIndexOf('\n', limit);
    if (cut < limit / 2) cut = remaining.lastIndexOf(' ', limit);
    if (cut <= 0) cut = limit;
    chunks.push(remaining.slice(0, cut).trimEnd());
    remaining = remaining.slice(cut).trimStart();
  }
  if (remaining.length) chunks.push(remaining);
  return chunks;
};

// Who a confirmation question was put to, when a reply asks one. Its Yes/No
// buttons carry that participant's id, so a tap by anyone else in the channel
// is turned away instead of answering for them.
interface ConfirmationPrompt {
  externalParticipantId: string;
  locale?: string | null;
}

// Source links become an action row of link buttons (≤5), mirroring
// Telegram's inline keyboard. A confirmation question adds a row of its own
// with Yes and No.
const buttonComponents = (
  buttons: SourceButton[],
  confirm: ConfirmationPrompt | null = null
) => {
  const rows: Array<{ type: 1; components: Record<string, unknown>[] }> = [];
  if (buttons.length > 0) {
    rows.push({
      type: 1,
      components: buttons
        .slice(0, utils.constants.DISCORD_MAX_SOURCE_BUTTONS)
        .map(b => ({
          type: 2,
          style: 5,
          label: b.text.slice(0, 80),
          url: b.url
        }))
    });
  }
  if (confirm) {
    const labels = utils.confirmationButtonLabels(confirm.locale);
    rows.push({
      type: 1,
      components: [
        {
          type: 2,
          style: 3,
          label: labels.yes,
          custom_id: utils.confirmationButtonId(
            'yes',
            confirm.externalParticipantId
          )
        },
        {
          type: 2,
          style: 4,
          label: labels.no,
          custom_id: utils.confirmationButtonId(
            'no',
            confirm.externalParticipantId
          )
        }
      ]
    });
  }
  return rows.length > 0 ? rows : undefined;
};

// The rows of a message without its Yes/No — what the message keeps once the
// question has been answered.
const withoutConfirmationRow = (rows: unknown): unknown[] =>
  (Array.isArray(rows) ? rows : []).filter(
    row =>
      !(
        (row as { components?: Array<{ custom_id?: unknown }> }).components ||
        []
      ).some(
        component =>
          typeof component.custom_id === 'string' &&
          utils.parseConfirmationButton(component.custom_id) !== null
      )
  );

const sendDiscordMessage = async (
  botToken: string,
  channelId: string,
  replyToMessageId: string | null,
  markdown: string,
  sourceButtons?: SourceButton[],
  confirm: ConfirmationPrompt | null = null
): Promise<ChannelSendOutcome> => {
  const content = markdownToDiscord(markdown);
  const chunks = chunkMessage(content);
  let outcome: ChannelSendOutcome = { sent: false, problem: null };
  for (let i = 0; i < chunks.length; i++) {
    const isLast = i === chunks.length - 1;
    const body: Record<string, unknown> = {
      content: chunks[i],
      // Never ping @everyone/roles/users from the bot's replies.
      allowed_mentions: { parse: [] }
    };
    // Reply-reference only the first chunk to the user's message.
    if (i === 0 && replyToMessageId) {
      body.message_reference = {
        message_id: replyToMessageId,
        fail_if_not_exists: false
      };
    }
    if (isLast) {
      const components = buttonComponents(sourceButtons ?? [], confirm);
      if (components) body.components = components;
    }
    const response = await fetch(
      `${DISCORD_BASE}/channels/${channelId}/messages`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bot ${botToken}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(body)
      }
    ).catch(() => undefined);
    if (response?.status === 401) {
      return addOutcome(outcome, {
        sent: false,
        problem: utils.DISCORD_TOKEN_PROBLEM
      });
    }
    // Missing Access or Missing Permissions in this one channel. A closed
    // or blocked DM is a 403 too, and nothing the owner can change.
    const refusal =
      response?.status === 403
        ? ((await response.json().catch(() => null)) as {
            code?: number;
          } | null)
        : null;
    outcome = addOutcome(outcome, {
      sent: !!response?.ok,
      problem: null,
      ...(refusal?.code === 50013 || refusal?.code === 50001
        ? { noPermission: true }
        : {})
    });
  }
  return outcome;
};

const sendDiscordTyping = async (
  botToken: string,
  channelId: string
): Promise<void> => {
  await fetch(`${DISCORD_BASE}/channels/${channelId}/typing`, {
    method: 'POST',
    headers: { Authorization: `Bot ${botToken}` }
  }).catch(() => undefined);
};

// A server channel's name, which the gateway's message doesn't carry. Asked
// of Discord only until the chat has one saved; its id stands in when the
// name can't be read.
const getDiscordChannelTitle = async (
  dbInstance: ReturnType<typeof db.create>,
  channelRowId: string,
  botToken: string,
  channelId: string,
  scope: string
): Promise<string> => {
  const [saved] = await dbInstance
    .select({ title: db.schema.channelConversation.title })
    .from(db.schema.channelConversation)
    .where(
      and(
        eq(db.schema.channelConversation.channelId, channelRowId),
        eq(db.schema.channelConversation.externalConversationId, channelId)
      )
    )
    .limit(1);
  if (saved?.title?.startsWith('#')) return saved.title;
  const fallback = saved?.title || `${scope} · ${channelId}`;
  try {
    const response = await fetch(`${DISCORD_BASE}/channels/${channelId}`, {
      headers: { Authorization: `Bot ${botToken}` },
      signal: AbortSignal.timeout(3000)
    });
    if (!response.ok) return fallback;
    const channel = (await response.json()) as { name?: string | null };
    return channel.name ? `#${channel.name}` : fallback;
  } catch {
    return fallback;
  }
};

const createDiscordNotifier = (
  botToken: string,
  channelId: string
): ChannelNotifier => ({
  toolStarted: async ({ toolName }) => {
    const message = utils.getToolStatusMessage(toolName);
    if (!message) return;
    await fetch(`${DISCORD_BASE}/channels/${channelId}/messages`, {
      method: 'POST',
      headers: {
        Authorization: `Bot ${botToken}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        content: `*${message}*`,
        allowed_mentions: { parse: [] }
      })
    }).catch(() => undefined);
  }
});

const sendDiscordAttachment = async (
  botToken: string,
  channelId: string,
  replyToMessageId: string | null,
  attachment: ChannelAttachment,
  env: Bindings
): Promise<void> => {
  const handler = getResourceHandler(env);
  const metadata: DiscordSendRequest = {
    botToken,
    channelId,
    replyToMessageId: replyToMessageId || undefined,
    content: attachment.caption
      ? markdownToDiscord(attachment.caption).slice(
          0,
          utils.constants.DISCORD_MESSAGE_LIMIT
        )
      : undefined
  };

  if (attachment.kind === 'remote-resource') {
    // A proxied (remote) resource: hand the container only the connection
    // details + resolved auth header. It reads, decodes, and uploads the file
    // itself, so the bytes never transit this worker (no 128 MiB ceiling).
    const payload: DiscordSendRemoteResourceRequest = {
      discord: metadata,
      remote: { ...attachment.remote, uri: attachment.uri }
    };
    const response = await handler.fetch(
      'http://resource-handler/discord/send-remote-resource',
      {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(payload)
      }
    );
    if (!response.ok) {
      const text = await response.text().catch(() => '');
      throw new Error(
        `Discord remote-resource send via container failed: ${response.status} ${text}`
      );
    }
    return;
  }

  // An artifact resource: the worker holds the bytes (R2 object or row content)
  // and posts them as multipart to the container's Discord upload flow.
  const { resource } = attachment;
  const mime =
    resource.mimeType || utils.constants.MIMETYPE_APPLICATION_OCTET_STREAM;
  let arrayBuffer: ArrayBuffer;
  let filename: string;
  if (resource.fileKey) {
    const object = await env.STORAGE_BUCKET.get(resource.fileKey);
    if (!object) {
      throw new Error(
        `Resource file not found in storage: ${resource.fileKey}`
      );
    }
    arrayBuffer = await object.arrayBuffer();
    filename = resource.fileName || resource.title || 'file';
  } else if (resource.content != null) {
    const bytes = new TextEncoder().encode(resource.content);
    arrayBuffer = bytes.buffer.slice(
      bytes.byteOffset,
      bytes.byteOffset + bytes.byteLength
    ) as ArrayBuffer;
    const baseName = resource.fileName || resource.title || 'file';
    filename = /\.[a-z0-9]+$/i.test(baseName) ? baseName : `${baseName}.txt`;
  } else {
    throw new Error(`Resource has no content or fileKey: ${resource.uri}`);
  }

  const form = new FormData();
  form.append('metadata', JSON.stringify(metadata));
  form.append('file', new Blob([arrayBuffer], { type: mime }), filename);

  const response = await handler.fetch('http://resource-handler/discord/send', {
    method: 'POST',
    body: form
  });
  if (!response.ok) {
    const text = await response.text().catch(() => '');
    throw new Error(
      `Discord send via container failed: ${response.status} ${text}`
    );
  }
};

interface DiscordRunOptions {
  channelId: string;
  externalConversationId: string;
  conversationTitle?: string | null;
  conversationScope: string;
  externalParticipantId: string;
  participantDisplayName?: string | null;
  participantMetadata?: Record<string, unknown>;
  userMessages: RunUserMessage[];
  promptId?: string | null;
  promptArtifactId?: string | null;
  promptTitle?: string | null;
  promptArgs?: Record<string, string>;
}

interface DiscordTurnResult {
  replyText: string;
  assistantMessageId?: string | null;
  // Past the daily limit and already told: nothing to send.
  silent?: boolean;
  attachments: ChannelAttachment[];
  sourceButtons: SourceButton[];
  confirmation: 'asked' | 'answered' | null;
}

// Run a channel turn and capture the reply pieces (text/attachments/buttons),
// converting any failure into a user-facing ref message — the two callers (the
// Gateway ingest path and the interaction path) deliver them differently.
const runDiscordTurn = async (
  c: Context<AppEnv>,
  channelRow: { id: string },
  botToken: string,
  options: DiscordRunOptions
): Promise<DiscordTurnResult> => {
  try {
    const result = await runChannelTurn(c, {
      ...options,
      notifier: createDiscordNotifier(botToken, options.externalConversationId),
      downloadVoiceNote: downloadDiscordVoiceNote
    });
    return {
      replyText: result.assistantText,
      assistantMessageId: result.assistantMessageId || null,
      silent: result.silent,
      attachments: result.attachments,
      sourceButtons: result.sourceButtons,
      confirmation: result.confirmation
    };
  } catch (error: any) {
    const { refId } = await dbUtils.handleError(c, error, {
      service: utils.constants.SERVICE_NAME_API,
      metadata: {
        source: 'channel-runner',
        platform: utils.constants.CHANNEL_PLATFORM_DISCORD,
        channelId: channelRow.id,
        channel: options.externalConversationId
      }
    });
    return {
      replyText: utils.channelErrorNotice(
        await replyLanguage(
          db.create(c),
          {
            channelId: channelRow.id,
            externalId: options.externalConversationId
          },
          options.userMessages.map(message => message.text).reverse(),
          (options.participantMetadata as { locale?: string } | undefined)
            ?.locale
        ),
        refId
      ),
      attachments: [],
      sourceButtons: [],
      confirmation: null
    };
  }
};

// Gateway ingest (free-form messages / @mentions / DMs)
interface IngestBody {
  message?: {
    id: string;
    channelId: string;
    guildId: string | null;
    isDm: boolean;
    content: string;
    // A voice message or audio attachment, by its CDN URL.
    voice?: {
      url: string;
      contentType: string | null;
      size: number | null;
      durationSeconds?: number | null;
    } | null;
    // A photo or document attachment, by its CDN URL.
    file?: {
      url: string;
      contentType: string | null;
      size: number | null;
      name: string | null;
    } | null;
    botUserId: string | null;
    author: {
      id: string;
      displayName?: string | null;
      username?: string | null;
    };
  };
}

// Called by the DiscordGatewayDO (via the SELF service binding) with a
// normalized message it received over the Gateway. Guarded by the internal
// secret — never exposed to Discord or the public.
export const handleDiscordIngest = async (c: Context<AppEnv>) => {
  const provided = c.req.header(utils.constants.MCP_INTERNAL_HEADER);
  const expected = utils.getEnv(c, 'MCP_INTERNAL_SECRET');
  if (!expected || provided !== expected) {
    return c.json({ ok: false, error: 'unauthorized' }, 401);
  }

  const channelId = c.req.param('channelId');
  if (!channelId) return c.json({ ok: false }, 400);

  const dbInstance = db.create(c);
  const [channelRow] = await dbInstance
    .select()
    .from(db.schema.channel)
    .where(eq(db.schema.channel.id, channelId))
    .limit(1);
  if (!channelRow) return c.json({ ok: false }, 404);
  if (channelRow.platform !== utils.constants.CHANNEL_PLATFORM_DISCORD) {
    return c.json({ ok: false, error: 'Wrong platform' }, 400);
  }
  if (channelRow.status !== utils.constants.STATUS_ACTIVE) {
    return c.json({ ok: true, skipped: 'disabled' });
  }

  const body = (await c.req.json().catch(() => ({}))) as IngestBody;
  const message = body.message;
  if (!message?.channelId || !message.author?.id) {
    return c.json({ ok: true });
  }

  const credentials = loadCredentials(c, channelRow.credentials);
  const scope = scopeForDiscord(message.isDm);
  const displayName = message.author.displayName || `user-${message.author.id}`;

  const cleanText = stripBotMention(message.content || '', message.botUserId);
  const voice: BufferedVoiceNote | null = message.voice?.url
    ? {
        ref: message.voice.url,
        mimeType: message.voice.contentType,
        size: message.voice.size,
        durationSeconds: message.voice.durationSeconds ?? null
      }
    : null;
  const file: BufferedChannelFile | null =
    !voice &&
    message.file?.url &&
    utils.resolveReadFilesEnabled(channelRow.config)
      ? {
          ref: message.file.url,
          mimeType: message.file.contentType,
          size: message.file.size,
          name: message.file.name
        }
      : null;
  const slashCommand = voice || file ? null : parseSlashCommandText(cleanText);

  if (slashCommand?.name === utils.constants.BOT_COMMAND_LINK) {
    // A link code must never be posted where others can read it — DMs only.
    const replyText = message.isDm
      ? await startChannelLink(c, {
          provider: utils.constants.CHANNEL_PLATFORM_DISCORD,
          externalId: message.author.id,
          channelId: channelRow.id,
          displayName
        })
      : 'For your security, account linking only works in a direct message — DM me and send /link there.';
    await sendDiscordMessage(
      credentials.botToken,
      message.channelId,
      message.id,
      replyText
    );
    return c.json({ ok: true });
  }

  // A bare @mention with no text and no command — nothing to act on.
  if (!cleanText && !slashCommand && !voice && !file) {
    return c.json({ ok: true });
  }

  const promptMatch = slashCommand
    ? await resolveSlashPrompt(c, channelRow.artifactId, slashCommand)
    : null;

  // Acknowledge straight away — the typing indicator is the only signal the
  // user gets while a burst is still being collected.
  const [conversationTitle] = await Promise.all([
    message.isDm
      ? `DM · ${displayName}`
      : getDiscordChannelTitle(
          dbInstance,
          channelRow.id,
          credentials.botToken,
          message.channelId,
          scope
        ),
    sendDiscordTyping(credentials.botToken, message.channelId)
  ]);

  const envelope: ChannelBufferEnvelope = {
    channelId: channelRow.id,
    platform: utils.constants.CHANNEL_PLATFORM_DISCORD,
    externalConversationId: message.channelId,
    conversationTitle,
    conversationScope: scope,
    externalParticipantId: message.author.id,
    participantDisplayName: displayName,
    participantMetadata: {
      guildId: message.guildId,
      username: message.author.username
    },
    // Reply-reference the burst's newest message.
    delivery: { replyToMessageId: message.id }
  };

  // A command is answered immediately and takes any pending text with it;
  // plain text waits for the burst to settle.
  const buffered: BufferedChannelMessage = {
    text: cleanText,
    externalMessageId: message.id,
    receivedAt: Date.now(),
    immediate: !!promptMatch,
    command: promptMatch,
    voice,
    file
  };

  if (await bufferChannelMessage(c, channelRow.config, envelope, buffered)) {
    return c.json({ ok: true });
  }

  // The buffer is unreachable: answer inline rather than drop the message.
  await runDiscordBatchAndReply(
    c,
    channelRow,
    credentials,
    envelope,
    toRunUserMessages([buffered]),
    promptMatch,
    null
  );

  return c.json({ ok: true });
};

// Called by the MessageBufferDO (through the internal ingest route) once a
// participant's burst has settled.
export const handleDiscordDebouncedBatch = async (
  c: Context<AppEnv>,
  channelRow: {
    id: string;
    artifactId: string;
    credentials: string;
    config: unknown;
  },
  envelope: ChannelBufferEnvelope,
  messages: BufferedChannelMessage[]
): Promise<void> => {
  const credentials = loadCredentials(c, channelRow.credentials);
  const interactionToken = pendingInteractionToken(messages);
  // A deferred interaction already shows Discord's own "thinking…" state.
  if (!interactionToken) {
    await sendDiscordTyping(
      credentials.botToken,
      envelope.externalConversationId
    );
  }
  await runDiscordBatchAndReply(
    c,
    channelRow,
    credentials,
    envelope,
    toRunUserMessages(messages),
    utils.batchCommand(messages),
    interactionToken
  );
};

// Voice messages are attachments on Discord's CDN, behind signed URLs that
// need no token.
const downloadDiscordVoiceNote: VoiceNoteDownload = (media, maxBytes) =>
  fetchVoiceNoteAudio(
    media.ref,
    ['cdn.discordapp.com', 'media.discordapp.net'],
    undefined,
    maxBytes,
    utils.bareMimeType(media.mimeType) === 'text/html'
  );

// The newest slash-command interaction in the batch still waiting on its
// deferred response. When there is one, the batch is answered by editing it —
// otherwise it would be left "thinking…" until Discord gave up on it.
const pendingInteractionToken = (
  messages: BufferedChannelMessage[]
): string | null => {
  for (let i = messages.length - 1; i >= 0; i--) {
    const token = messages[i].reply?.interactionToken;
    if (typeof token === 'string' && token) return token;
  }
  return null;
};

type DiscordPromptMatch = Awaited<ReturnType<typeof resolveSlashPrompt>>;

// Run one turn and deliver the reply: by editing a slash command's deferred
// interaction response when the batch carries one, otherwise as a message in
// the Discord channel. Shared by the buffer's flush and the inline fallback.
const runDiscordBatchAndReply = async (
  c: Context<AppEnv>,
  channelRow: { id: string; metadata?: unknown },
  credentials: DiscordCredentials,
  envelope: ChannelBufferEnvelope,
  userMessages: RunUserMessage[],
  promptMatch: DiscordPromptMatch,
  interactionToken: string | null
): Promise<void> => {
  const { botToken } = credentials;
  const delivery = envelope.delivery as { replyToMessageId?: unknown };
  const replyToMessageId =
    typeof delivery.replyToMessageId === 'string'
      ? delivery.replyToMessageId
      : null;
  const conversationId = envelope.externalConversationId;

  const result = await runDiscordTurn(c, channelRow, botToken, {
    channelId: envelope.channelId,
    externalConversationId: conversationId,
    conversationTitle: envelope.conversationTitle,
    conversationScope: envelope.conversationScope,
    externalParticipantId: envelope.externalParticipantId,
    participantDisplayName: envelope.participantDisplayName,
    participantMetadata: envelope.participantMetadata || undefined,
    userMessages,
    promptId: promptMatch?.promptId || null,
    promptArtifactId: promptMatch?.artifactPromptId ?? null,
    promptTitle: promptMatch?.promptTitle ?? null,
    promptArgs: promptMatch?.args || undefined
  });

  // Past the daily limit and already told: a message gets nothing. A slash
  // command still has a deferred response waiting, which must be answered or
  // it shows "thinking…" until Discord gives up, so it gets the notice again.
  if (result.silent) {
    if (!interactionToken) return;
    result.replyText = utils.participantLimitNotice(
      envelope.participantMetadata?.locale as string | undefined
    );
  }

  const confirm: ConfirmationPrompt | null =
    result.confirmation === 'asked'
      ? {
          externalParticipantId: envelope.externalParticipantId,
          locale: envelope.participantMetadata?.locale as string | undefined
        }
      : null;

  if (interactionToken) {
    await editInteractionOriginal(
      credentials.applicationId,
      interactionToken,
      result.replyText,
      result.sourceButtons,
      confirm
    );
  } else {
    const outcome = await sendDiscordMessage(
      botToken,
      conversationId,
      replyToMessageId,
      result.replyText,
      result.sourceButtons,
      confirm
    );
    await afterBotReply(
      c,
      channelRow,
      result.assistantMessageId ?? null,
      outcome
    );
  }

  for (const attachment of result.attachments) {
    await sendDiscordAttachment(
      botToken,
      conversationId,
      interactionToken ? null : replyToMessageId,
      attachment,
      c.env
    ).catch(err =>
      dbUtils.handleError(c, err, {
        service: utils.constants.SERVICE_NAME_API,
        metadata: {
          source: 'sendDiscordAttachment',
          channelId: channelRow.id,
          channel: conversationId,
          resourceId:
            attachment.kind === 'artifact'
              ? attachment.resource.id
              : attachment.uri
        }
      })
    );
  }
};

// Interactions endpoint (native slash commands)

interface DiscordInteraction {
  type: number;
  id?: string;
  token: string;
  data?: {
    name?: string;
    options?: Array<{ name: string; value?: unknown }>;
    custom_id?: string;
  };
  message?: { id: string; components?: unknown[] };
  locale?: string;
  channel_id?: string;
  channel?: { name?: string | null };
  guild_id?: string;
  member?: { user?: { id: string; username?: string; global_name?: string } };
  user?: { id: string; username?: string; global_name?: string };
}

const interactionChannelTitle = (
  interaction: DiscordInteraction
): string | null =>
  interaction.guild_id && interaction.channel?.name
    ? `#${interaction.channel.name}`
    : null;

const verifyDiscordSignature = async (
  publicKey: string,
  signature: string | undefined,
  timestamp: string | undefined,
  rawBody: string
): Promise<boolean> => {
  if (!signature || !timestamp || !publicKey) return false;
  try {
    const keyBytes = utils.hexToBytes(publicKey) as BufferSource;
    const sigBytes = utils.hexToBytes(signature) as BufferSource;
    const msgBytes = new TextEncoder().encode(
      timestamp + rawBody
    ) as BufferSource;
    const key = await crypto.subtle.importKey(
      'raw',
      keyBytes,
      { name: 'Ed25519' },
      false,
      ['verify']
    );
    return await crypto.subtle.verify('Ed25519', key, sigBytes, msgBytes);
  } catch {
    return false;
  }
};

// Edit the deferred interaction's original response with the final answer +
// optional source buttons.
const editInteractionOriginal = async (
  applicationId: string,
  token: string,
  markdown: string,
  sourceButtons: SourceButton[],
  confirm: ConfirmationPrompt | null = null
): Promise<void> => {
  const chunks = chunkMessage(markdownToDiscord(markdown));
  const components = buttonComponents(sourceButtons, confirm);
  const body: Record<string, unknown> = {
    content: chunks[0],
    allowed_mentions: { parse: [] }
  };
  if (chunks.length === 1 && components) body.components = components;
  await fetch(
    `${DISCORD_BASE}/webhooks/${applicationId}/${token}/messages/@original`,
    {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    }
  ).catch(() => undefined);

  // Remaining chunks (and buttons on the last) go out as follow-up messages.
  for (let i = 1; i < chunks.length; i++) {
    const isLast = i === chunks.length - 1;
    const followBody: Record<string, unknown> = {
      content: chunks[i],
      allowed_mentions: { parse: [] }
    };
    if (isLast && components) followBody.components = components;
    await fetch(`${DISCORD_BASE}/webhooks/${applicationId}/${token}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(followBody)
    }).catch(() => undefined);
  }
};

const interactionUserId = (i: DiscordInteraction): string | null =>
  i.member?.user?.id || i.user?.id || null;

// For the participant's metadata, as a plain message stores it.
const interactionUsername = (i: DiscordInteraction): { username?: string } => {
  const username = (i.member?.user || i.user)?.username;
  return username ? { username } : {};
};

const interactionUserName = (i: DiscordInteraction): string | null => {
  const u = i.member?.user || i.user;
  return u?.global_name || u?.username || null;
};

export const handleDiscordInteraction = async (c: Context<AppEnv>) => {
  const channelId = c.req.param('channelId');
  if (!channelId) return c.json({ error: 'Missing channelId' }, 400);

  const dbInstance = db.create(c);
  const [channelRow] = await dbInstance
    .select()
    .from(db.schema.channel)
    .where(eq(db.schema.channel.id, channelId))
    .limit(1);
  if (!channelRow) return c.json({ ok: false }, 404);
  if (channelRow.platform !== utils.constants.CHANNEL_PLATFORM_DISCORD) {
    return c.json({ ok: false, error: 'Wrong platform' }, 400);
  }

  const credentials = loadCredentials(c, channelRow.credentials);

  // Discord signs every interaction (Ed25519 over `{timestamp}{rawBody}`).
  const rawBody = await c.req.text();
  const signature = c.req.header(utils.constants.DISCORD_SIGNATURE_HEADER);
  const timestamp = c.req.header(utils.constants.DISCORD_TIMESTAMP_HEADER);
  const valid = await verifyDiscordSignature(
    credentials.publicKey,
    signature,
    timestamp,
    rawBody
  );
  if (!valid) {
    return c.json({ error: 'invalid request signature' }, 401);
  }

  let interaction: DiscordInteraction;
  try {
    interaction = JSON.parse(rawBody) as DiscordInteraction;
  } catch {
    return c.json({ error: 'bad payload' }, 400);
  }

  // The endpoint-verification handshake Discord performs when you save the
  // Interactions URL — must always be answered.
  if (interaction.type === utils.constants.DISCORD_INTERACTION_TYPE_PING) {
    return c.json({ type: utils.constants.DISCORD_INTERACTION_RESPONSE_PONG });
  }

  if (
    interaction.type ===
    utils.constants.DISCORD_INTERACTION_TYPE_MESSAGE_COMPONENT
  ) {
    return handleConfirmationButton(c, channelRow, credentials, interaction);
  }

  if (
    interaction.type !==
    utils.constants.DISCORD_INTERACTION_TYPE_APPLICATION_COMMAND
  ) {
    return c.json({ type: utils.constants.DISCORD_INTERACTION_RESPONSE_PONG });
  }

  // Ephemeral reply helper (flags: 64 = ephemeral, type 4 = message w/ source).
  const ephemeral = (content: string) =>
    c.json({ type: 4, data: { content, flags: 64 } });

  if (channelRow.status !== utils.constants.STATUS_ACTIVE) {
    return ephemeral('This channel is currently disabled.');
  }

  const name = (interaction.data?.name || '').toLowerCase();
  const userId = interactionUserId(interaction);
  const conversationId = interaction.channel_id;
  if (!name || !userId || !conversationId) {
    return ephemeral('Sorry, I could not read that command.');
  }

  const textOption = (interaction.data?.options || []).find(
    o => o.name === 'text'
  );
  const trailingText =
    typeof textOption?.value === 'string' ? textOption.value.trim() : '';

  if (name === utils.constants.BOT_COMMAND_LINK) {
    // A slash command reply is ephemeral (only the invoker sees it), so a link
    // code is safe even in a server channel.
    const replyText = await startChannelLink(c, {
      provider: utils.constants.CHANNEL_PLATFORM_DISCORD,
      externalId: userId,
      channelId: channelRow.id,
      displayName: interactionUserName(interaction) || ''
    });
    return ephemeral(replyText);
  }

  const promptMatch = await resolveSlashPrompt(c, channelRow.artifactId, {
    name,
    trailingText
  });

  const scope = scopeForDiscord(!interaction.guild_id);
  const displayName = interactionUserName(interaction);
  const interactionToken = interaction.token;

  // Ack with a deferred response so Discord doesn't time out (3s); the buffer
  // runs the turn and edits that response when it finishes. Not waitUntil: a
  // long answer outlives the ~30 seconds it gets after the ack.
  const envelope: ChannelBufferEnvelope = {
    channelId: channelRow.id,
    platform: utils.constants.CHANNEL_PLATFORM_DISCORD,
    externalConversationId: conversationId,
    conversationTitle: interactionChannelTitle(interaction),
    conversationScope: scope,
    externalParticipantId: userId,
    participantDisplayName: displayName,
    participantMetadata: {
      viaSlashCommand: true,
      guildId: interaction.guild_id || null,
      ...interactionUsername(interaction)
    },
    delivery: {}
  };
  const buffered: BufferedChannelMessage = {
    text: trailingText || `/${name}`,
    externalMessageId: null,
    receivedAt: Date.now(),
    immediate: true,
    command: promptMatch,
    reply: { interactionToken }
  };

  if (!(await bufferChannelMessage(c, null, envelope, buffered))) {
    // The buffer is unreachable: fall back to running the turn after the ack.
    c.executionCtx.waitUntil(
      runDiscordBatchAndReply(
        c,
        channelRow,
        credentials,
        envelope,
        [buffered],
        promptMatch,
        interactionToken
      ).catch(err =>
        dbUtils.handleError(c, err, {
          service: utils.constants.SERVICE_NAME_API,
          metadata: {
            source: 'channel-runner',
            platform: utils.constants.CHANNEL_PLATFORM_DISCORD,
            channelId: channelRow.id,
            channel: conversationId,
            command: name
          }
        })
      )
    );
  }

  return c.json({
    type: utils.constants.DISCORD_INTERACTION_RESPONSE_DEFERRED
  });
};

// account linking
// bot identity + gateway control

// `GET /users/@me` — confirms the bot token and returns the bot's identity, used
// at channel-create time for the bot card + duplicate-connection detection.
export const getDiscordBotInfo = async (
  botToken: string
): Promise<DiscordBotInfo> => {
  const response = await fetch(`${DISCORD_BASE}/users/@me`, {
    headers: { Authorization: `Bot ${botToken}` }
  });
  const data = (await response.json().catch(() => ({}))) as {
    id?: string;
    username?: string;
    global_name?: string | null;
    discriminator?: string;
    message?: string;
  };
  if (!response.ok || !data.id) {
    throw new Error(`Discord users/@me failed: ${data.message || 'unknown'}`);
  }
  return {
    id: data.id,
    username: data.username,
    globalName: data.global_name,
    discriminator: data.discriminator
  };
};

// Start (or restart) the persistent Gateway connection for a channel. One DO
// per channelId. Best-effort — a gateway hiccup must not fail the channel write.
export const startGateway = async (
  c: Context<AppEnv>,
  channelId: string
): Promise<void> => {
  try {
    const ns = c.env.DISCORD_GATEWAY;
    const stub = ns.get(ns.idFromName(channelId));
    await stub.start(channelId);
  } catch (error) {
    // Not fatal to create() — the channel still works once the gateway is up,
    // but record the failure so a bot that never comes online is diagnosable.
    await dbUtils.handleError(c, error, {
      service: utils.constants.SERVICE_NAME_API,
      metadata: {
        source: 'startGateway',
        platform: utils.constants.CHANNEL_PLATFORM_DISCORD,
        channelId
      }
    });
  }
};

export const stopGateway = async (
  c: Context<AppEnv>,
  channelId: string
): Promise<void> => {
  try {
    const ns = c.env.DISCORD_GATEWAY;
    const stub = ns.get(ns.idFromName(channelId));
    await stub.stop();
  } catch {
    // Nothing to stop / already gone.
  }
};

// A tap on the Yes/No under a confirmation question. It becomes the
// participant's reply — "yes" or "no", exactly as if they had typed it — in
// the same conversation their messages go to, and the buttons come off the
// question in the same response, so it can't be answered twice.
const handleConfirmationButton = async (
  c: Context<AppEnv>,
  channelRow: { id: string; status: string },
  credentials: DiscordCredentials,
  interaction: DiscordInteraction
) => {
  const ephemeral = (content: string) =>
    c.json({ type: 4, data: { content, flags: 64 } });

  const button = utils.parseConfirmationButton(
    interaction.data?.custom_id || ''
  );
  const userId = interactionUserId(interaction);
  const conversationId = interaction.channel_id;
  if (!button || !userId || !conversationId || !interaction.message) {
    return c.json({
      type: utils.constants.DISCORD_INTERACTION_RESPONSE_UPDATE_MESSAGE,
      data: {}
    });
  }
  if (channelRow.status !== utils.constants.STATUS_ACTIVE) {
    return ephemeral('This channel is currently disabled.');
  }
  if (button.externalParticipantId !== userId) {
    return ephemeral('Only the person who was asked can answer this.');
  }
  // Answered by a typed reply, or left past its time: the tap would reach the
  // model as a bare "yes" about nothing. Say so, and take the buttons off.
  if (
    !(await hasOpenConfirmation(
      db.create(c),
      channelRow.id,
      conversationId,
      userId
    ))
  ) {
    c.executionCtx.waitUntil(
      fetch(
        `${DISCORD_BASE}/channels/${conversationId}/messages/${interaction.message.id}`,
        {
          method: 'PATCH',
          headers: {
            Authorization: `Bot ${credentials.botToken}`,
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({
            components: withoutConfirmationRow(interaction.message.components)
          })
        }
      ).then(
        () => undefined,
        () => undefined
      )
    );
    return ephemeral(
      'This question is closed. Ask again if you still want it done.'
    );
  }

  const displayName = interactionUserName(interaction) || `user-${userId}`;
  const scope = scopeForDiscord(!interaction.guild_id);
  const envelope: ChannelBufferEnvelope = {
    channelId: channelRow.id,
    platform: utils.constants.CHANNEL_PLATFORM_DISCORD,
    externalConversationId: conversationId,
    conversationTitle: interaction.guild_id
      ? interactionChannelTitle(interaction)
      : `DM · ${displayName}`,
    conversationScope: scope,
    externalParticipantId: userId,
    participantDisplayName: displayName,
    participantMetadata: {
      guildId: interaction.guild_id || null,
      locale: interaction.locale || null,
      ...interactionUsername(interaction)
    },
    delivery: { replyToMessageId: interaction.message.id }
  };
  const buffered: BufferedChannelMessage = {
    text: button.text,
    externalMessageId: interaction.id || null,
    receivedAt: Date.now(),
    immediate: true
  };

  if (!(await bufferChannelMessage(c, null, envelope, buffered))) {
    // The buffer is unreachable: run the turn after the response instead.
    c.executionCtx.waitUntil(
      runDiscordBatchAndReply(
        c,
        channelRow,
        credentials,
        envelope,
        [buffered],
        null,
        null
      ).catch(err =>
        dbUtils.handleError(c, err, {
          service: utils.constants.SERVICE_NAME_API,
          metadata: {
            source: 'channel-runner',
            platform: utils.constants.CHANNEL_PLATFORM_DISCORD,
            channelId: channelRow.id,
            channel: conversationId
          }
        })
      )
    );
  }

  return c.json({
    type: utils.constants.DISCORD_INTERACTION_RESPONSE_UPDATE_MESSAGE,
    data: { components: withoutConfirmationRow(interaction.message.components) }
  });
};
