import { Context } from 'hono';
import { and, eq, inArray } from 'drizzle-orm';
import { db, utils as dbUtils } from '@ganju/db';
import { utils } from '@ganju/utils';
import type {
  ChannelNotifier,
  WhatsappSendRequest,
  WhatsappSendRemoteResourceRequest
} from '@ganju/utils';
import { getResourceHandler } from '@ganju/containers';
import { applyBroadcastStatuses } from '../../utils/broadcasts';

import { runChannelTurn } from './runner';
import { replyLanguage } from './language';
import { resolveSlashPrompt } from './slashPrompt';
import { bufferChannelMessage, toRunUserMessages } from './debounce';
import { MediaTooLarge, readCappedBody } from './voiceNotes';
import { markdownToWhatsapp } from '../../utils';
import { notifyStoppedTemplates } from '../../utils/whatsappTemplates';
import { startChannelLink } from './link';
import { addOutcome, afterBotReply } from './health';
import type { ChannelSendOutcome } from './health';

import type { ChannelAttachment, RunUserMessage } from './runner';
import type { ParsedSlashCommand } from './slashPrompt';
import type {
  BufferedChannelMessage,
  BufferedVoiceNote,
  BufferedChannelFile,
  ChannelBufferEnvelope
} from '@ganju/utils';
import type { WhatsappTemplateTransition } from '@ganju/db';
import type {
  ConversationOrigin,
  WhatsappEcho,
  WhatsappReferral
} from '@ganju/utils';
import type { AppEnv, Bindings } from '../../types';

const WHATSAPP_BASE = `${utils.constants.WHATSAPP_API_BASE}/${utils.constants.WHATSAPP_API_VERSION}`;

interface WhatsappCredentials {
  accessToken: string;
  phoneNumberId: string;
  // The token the tenant types into the Meta app dashboard's webhook config; we
  // echo hub.challenge only when the GET handshake presents this value.
  verifyToken: string;
  // The Meta app secret — used to verify the x-hub-signature-256 on every POST.
  appSecret: string;
  // The WhatsApp Business Account the number belongs to; its message
  // templates live there.
  businessAccountId?: string;
}

export interface WhatsappBotInfo {
  // The Cloud API phone-number id — what inbound webhooks are addressed to and
  // the key for duplicate-connection detection.
  id: string;
  phoneNumberId: string;
  displayPhoneNumber?: string;
  verifiedName?: string;
}

// Inbound webhook payload (Cloud API). Status receipts arrive under
// `value.statuses`: only a failed one is kept, as an error.
interface WhatsappInboundMessage {
  // Left out for a customer with a username who hasn't shared their number;
  // from_user_id is always there.
  from?: string;
  from_user_id?: string;
  id: string;
  timestamp?: string;
  type: string;
  text?: { body?: string };
  // A voice note (`voice: true`) or a forwarded audio file.
  audio?: { id?: string; mime_type?: string; voice?: boolean };
  image?: { id?: string; mime_type?: string; caption?: string };
  document?: {
    id?: string;
    mime_type?: string;
    filename?: string;
    caption?: string;
  };
  // A tap on a reply button — the Yes/No under a confirmation question.
  interactive?: {
    type?: string;
    button_reply?: { id?: string; title?: string };
  };
  // Set when the customer came from a click-to-WhatsApp ad or post.
  referral?: WhatsappReferral;
  // A tap on a template's quick reply, such as its stop button.
  button?: { payload?: string; text?: string };
}

// Whether a message is of a kind that can carry text at all.
const inboundKind = (message: WhatsappInboundMessage): boolean =>
  ['text', 'button', 'interactive'].includes(message.type);

// What an inbound message says, as text: a typed message's body, or the answer
// a confirmation button stands for when it was tapped by the participant it
// was put to. Anything else — media, other interactive types — is null.
const inboundText = (
  message: WhatsappInboundMessage,
  // Every id the sender goes by: the button was made out to one of them.
  senderIds: string[]
): string | null => {
  if (message.type === 'text') return message.text?.body || null;
  // Read as if typed: the stop button's text opts out like "STOP".
  if (message.type === 'button') return message.button?.text || null;
  if (
    message.type === 'interactive' &&
    message.interactive?.type === 'button_reply'
  ) {
    const button = utils.parseConfirmationButton(
      message.interactive.button_reply?.id || ''
    );
    if (button && senderIds.includes(button.externalParticipantId)) {
      return button.text;
    }
  }
  return null;
};

// The audio a customer sent, to transcribe and answer as if typed.
const inboundVoice = (
  message: WhatsappInboundMessage
): BufferedVoiceNote | null =>
  message.type === 'audio' && message.audio?.id
    ? { ref: message.audio.id, mimeType: message.audio.mime_type || null }
    : null;

// A photo or document a customer sent, with the caption typed under it.
const inboundFile = (
  message: WhatsappInboundMessage
): { file: BufferedChannelFile; caption: string } | null => {
  const media =
    message.type === 'image'
      ? message.image
      : message.type === 'document'
        ? message.document
        : null;
  if (!media?.id) return null;
  return {
    file: {
      ref: media.id,
      mimeType: media.mime_type || null,
      name: message.document?.filename || null
    },
    caption: media.caption || ''
  };
};

interface WhatsappWebhookValue {
  event?: string;
  message_template_id?: number | string;
  reason?: string;
  new_category?: string;
  messaging_product?: string;
  metadata?: { display_phone_number?: string; phone_number_id?: string };
  contacts?: Array<{
    profile?: { name?: string; username?: string };
    wa_id?: string;
    user_id?: string;
  }>;
  messages?: WhatsappInboundMessage[];
  statuses?: WhatsappStatus[];
  // A customer stopping or resuming marketing messages in WhatsApp itself.
  user_preferences?: Array<{
    wa_id?: string;
    user_id?: string;
    category?: string;
    value?: string;
  }>;
}

interface WhatsappStatus {
  id?: string;
  status?: string;
  recipient_id?: string;
  recipient_user_id?: string;
  errors?: Array<{
    code?: number;
    title?: string;
    message?: string;
    error_data?: { details?: string };
  }>;
}

interface WhatsappWebhookPayload {
  object?: string;
  entry?: Array<{
    id?: string;
    changes?: Array<{ field?: string; value?: WhatsappWebhookValue }>;
  }>;
}

const loadCredentials = (
  c: Context<AppEnv>,
  encrypted: string
): WhatsappCredentials => {
  const encryptionKey = utils.getCredentialEncryptionKey(c);
  return JSON.parse(
    utils.decryptString(encrypted, encryptionKey)
  ) as WhatsappCredentials;
};

// The GET handshake Meta performs when you save the Callback URL in the app
// dashboard: echo hub.challenge verbatim when hub.verify_token matches the
// channel's stored token (and hub.mode is "subscribe"). Works regardless of the
// channel's status so the URL can always be (re)verified.
export const handleWhatsappVerification = async (c: Context<AppEnv>) => {
  const channelId = c.req.param('channelId');
  if (!channelId) return c.json({ ok: false }, 400);

  const dbInstance = db.create(c);
  const [channelRow] = await dbInstance
    .select()
    .from(db.schema.channel)
    .where(eq(db.schema.channel.id, channelId))
    .limit(1);

  if (!channelRow) return c.json({ ok: false }, 404);
  if (channelRow.platform !== utils.constants.CHANNEL_PLATFORM_WHATSAPP) {
    return c.json({ ok: false, error: 'Wrong platform' }, 400);
  }

  const mode = c.req.query(utils.constants.WHATSAPP_HUB_MODE_PARAM);
  const token = c.req.query(utils.constants.WHATSAPP_HUB_VERIFY_TOKEN_PARAM);
  const challenge = c.req.query(utils.constants.WHATSAPP_HUB_CHALLENGE_PARAM);

  const { verifyToken } = loadCredentials(c, channelRow.credentials);
  if (
    mode !== utils.constants.WHATSAPP_HUB_MODE_SUBSCRIBE ||
    !token ||
    !challenge ||
    !utils.timingSafeEqual(token, verifyToken)
  ) {
    return c.json({ ok: false, error: 'Verification failed' }, 403);
  }

  // Meta expects the raw challenge string echoed back as plain text.
  return c.text(challenge);
};

export const handleWhatsappWebhook = async (c: Context<AppEnv>) => {
  const channelId = c.req.param('channelId');
  if (!channelId) throw new Error('Missing channelId');

  const dbInstance = db.create(c);
  const [channelRow] = await dbInstance
    .select()
    .from(db.schema.channel)
    .where(eq(db.schema.channel.id, channelId))
    .limit(1);

  if (!channelRow) return c.json({ ok: false }, 404);
  if (channelRow.platform !== utils.constants.CHANNEL_PLATFORM_WHATSAPP) {
    return c.json({ ok: false, error: 'Wrong platform' }, 400);
  }

  const credentials = loadCredentials(c, channelRow.credentials);

  // Meta signs every webhook with the app secret over the RAW body — read it
  // once as text (we must not consume it again with c.req.json()).
  const rawBody = await c.req.text();
  const signature = c.req.header(utils.constants.WHATSAPP_SIGNATURE_HEADER);
  const signatureValid = await verifyWhatsappSignature(
    credentials.appSecret,
    signature,
    rawBody
  );
  if (!signatureValid) {
    return c.json({ ok: false, error: 'Invalid signature' }, 401);
  }

  let payload: WhatsappWebhookPayload;
  try {
    payload = JSON.parse(rawBody) as WhatsappWebhookPayload;
  } catch {
    return c.json({ ok: true });
  }

  // A Meta app sends every number's events to each of its callbacks, signed
  // with the same secret: only this channel's number and business account
  // are handled here, or another channel's bot answers its messages.
  // Template reviews apply whether or not the bot is paused; a message in the
  // same call is still handled below.
  const templateChanges = utils.whatsappAccountChanges(
    payload,
    credentials.businessAccountId,
    [TEMPLATE_STATUS_FIELD, TEMPLATE_CATEGORY_FIELD]
  );
  if (templateChanges.length > 0) {
    c.executionCtx.waitUntil(
      applyTemplateChanges(
        c,
        channelRow.id,
        credentials,
        templateChanges
      ).catch(err =>
        dbUtils.handleError(c, err, {
          service: utils.constants.SERVICE_NAME_API,
          metadata: {
            source: 'whatsapp-template-webhook',
            channelId: channelRow.id
          }
        })
      )
    );
  }

  // A customer stopped (or resumed) marketing messages from WhatsApp's own
  // menu: kept like a "STOP" in the chat, with nothing answered.
  const preferences = (payload.entry ?? [])
    .flatMap(entry => entry.changes ?? [])
    .filter(
      change =>
        change.field === 'user_preferences' &&
        change.value?.metadata?.phone_number_id === credentials.phoneNumberId
    )
    .flatMap(change => change.value?.user_preferences ?? [])
    .filter(
      pref =>
        pref.category === 'marketing_messages' &&
        !!(pref.wa_id || pref.user_id) &&
        (pref.value === 'stop' || pref.value === 'resume')
    );
  for (const pref of preferences) {
    c.executionCtx.waitUntil(
      (async () => {
        const executor = db.create(c);
        // Their chat may be filed under the id this event leaves out.
        const filed = await db.channels.resolveWhatsappCustomerId(executor, {
          channelId: channelRow.id,
          number: pref.wa_id,
          userId: pref.user_id
        });
        await db.channels.setMarketingOptOut(executor, {
          channelId: channelRow.id,
          externalUserIds: [
            ...new Set([
              ...(pref.wa_id ? utils.whatsappIdVariants(pref.wa_id) : []),
              ...(pref.user_id ? [pref.user_id] : []),
              filed
            ])
          ],
          optedOut: pref.value === 'stop'
        });
      })().catch(err =>
        dbUtils.handleError(c, err, {
          service: utils.constants.SERVICE_NAME_API,
          metadata: {
            source: 'whatsapp-user-preferences',
            channelId: channelRow.id
          }
        })
      )
    );
  }

  // Meta can accept a send and fail to deliver it later (a marketing limit, a
  // blocked number): the only trace is this receipt.
  const failed = (payload.entry ?? [])
    .flatMap(entry => entry.changes ?? [])
    .filter(change => {
      const to = change.value?.metadata?.phone_number_id;
      return !to || to === credentials.phoneNumberId;
    })
    .flatMap(change => change.value?.statuses ?? [])
    .filter(status => status.status === 'failed');
  for (const status of failed) {
    const error = status.errors?.[0];
    c.executionCtx.waitUntil(
      dbUtils.handleError(
        c,
        new Error(
          `WhatsApp message not delivered: ${error?.code ?? '?'} ${error?.title ?? ''}`.trim()
        ),
        {
          service: utils.constants.SERVICE_NAME_API,
          metadata: {
            source: 'whatsapp-delivery-failed',
            channelId: channelRow.id,
            messageId: status.id,
            code: error?.code,
            details: error?.error_data?.details ?? error?.message
          }
        }
      )
    );
  }

  // A delivery receipt names the customer by number and user id together.
  const delivered = (payload.entry ?? [])
    .flatMap(entry => entry.changes ?? [])
    .filter(change => {
      const to = change.value?.metadata?.phone_number_id;
      return !to || to === credentials.phoneNumberId;
    })
    .flatMap(change => change.value?.statuses ?? [])
    .filter(
      status =>
        status.status === 'delivered' &&
        !!status.recipient_id &&
        !!status.recipient_user_id &&
        /^\d+$/.test(status.recipient_id)
    );
  for (const status of delivered) {
    c.executionCtx.waitUntil(
      db.channels
        .rememberWhatsappUserId(db.create(c), {
          channelId: channelRow.id,
          number: status.recipient_id!,
          userId: status.recipient_user_id!
        })
        .catch(err => console.error('whatsapp-user-id-failed', err))
    );
  }

  // A broadcast's recipients follow Meta's receipts: delivered, read, failed.
  const receipts = (payload.entry ?? [])
    .flatMap(entry => entry.changes ?? [])
    .filter(change => {
      const to = change.value?.metadata?.phone_number_id;
      return !to || to === credentials.phoneNumberId;
    })
    .flatMap(change => change.value?.statuses ?? [])
    .filter(status => !!status.id && !!status.status);
  if (receipts.length > 0) {
    c.executionCtx.waitUntil(
      applyBroadcastStatuses(
        db.create(c),
        receipts.map(status => {
          const error = status.errors?.[0];
          return {
            id: status.id!,
            status: status.status!,
            error: error
              ? utils.whatsappSendError(
                  error.code,
                  error.error_data?.details ?? error.message
                ).text
              : null
          };
        })
      ).catch(err => console.error('broadcast-status-failed', err))
    );
  }

  // Contacts and past chats a number on the WhatsApp Business app shares once
  // after connecting. Not imported yet; logged so a connection can be checked.
  for (const change of utils.whatsappAccountChanges(
    payload,
    credentials.businessAccountId,
    ['history', 'smb_app_state_sync']
  )) {
    console.log('whatsapp-sync-event', channelRow.id, change.field);
  }

  // What the team wrote from the WhatsApp Business app or WhatsApp Web on
  // this number. Kept while the bot is paused too, so the chat stays whole.
  const echoes = utils.whatsappEchoes(payload, credentials.phoneNumberId);
  if (echoes.length > 0) {
    c.executionCtx.waitUntil(
      recordTeamEchoes(c, channelRow, echoes).catch(err =>
        dbUtils.handleError(c, err, {
          service: utils.constants.SERVICE_NAME_API,
          metadata: { source: 'whatsapp-echo', channelId: channelRow.id }
        })
      )
    );
  }

  if (channelRow.status !== utils.constants.STATUS_ACTIVE) {
    return c.json({ ok: true, skipped: 'disabled' });
  }

  // The change carrying a message for this number, wherever Meta put it.
  const value = utils.whatsappMessageChange(payload, credentials.phoneNumberId);

  const message = value?.messages?.[0];
  // Only react to inbound text, voice notes, confirmation-button taps, and
  // photos and documents where the project reads them — ignore status
  // receipts and the media/interactive types we don't render.
  const voice = message ? inboundVoice(message) : null;
  const sent = message ? inboundFile(message) : null;
  const file =
    sent && utils.resolveReadFilesEnabled(channelRow.config) ? sent : null;
  // Meta leaves the number out for a customer with a username who hides it,
  // and sends their user id every time.
  const number = message?.from || '';
  const userId = message?.from_user_id || '';
  const replyTo = number || userId;
  if (!message || !replyTo || (!voice && !file && !inboundKind(message))) {
    return c.json({ ok: true });
  }
  const from = await db.channels.resolveWhatsappCustomerId(dbInstance, {
    channelId: channelRow.id,
    number,
    userId
  });
  const text =
    inboundText(message, [number, userId, from].filter(Boolean)) ||
    file?.caption ||
    null;
  if (!text && !voice && !file) {
    return c.json({ ok: true });
  }

  // Meta resends a webhook when we don't 200 in time, and the resend repeats a
  // message we may already be handling. Unlike Slack there's no retry header, so
  // we dedupe on the message id (wamid): if we've already recorded it for this
  // channel, drop it. (Meta spaces retries out by minutes, by which point the
  // runner's user-message insert exists, so this catches the common case.) A
  // resend that arrives while the message is still buffered hasn't been written
  // yet — the buffer dedupes that one on the same wamid when it's pushed.
  if (await isMessageAlreadyHandled(dbInstance, channelRow.id, message.id)) {
    return c.json({ ok: true });
  }

  const contact = value?.contacts?.[0];
  const username = contact?.profile?.username || '';
  const displayName = contact?.profile?.name || username || `user-${from}`;

  // Hand the message on after acking, so Meta doesn't time out and resend
  // (which would duplicate the work). This only classifies and buffers it —
  // the turn runs from the buffer, beyond waitUntil's 30-second reach. Mirrors
  // the Slack path.
  c.executionCtx.waitUntil(
    processWhatsappMessage(c, channelRow, credentials, {
      from,
      replyTo,
      identity: {
        ...(username ? { username } : {}),
        ...(userId && userId !== from ? { whatsappUserId: userId } : {}),
        ...(number && number !== from ? { whatsappNumber: number } : {})
      },
      messageId: message.id,
      text: text || '',
      voice,
      file: file?.file ?? null,
      displayName,
      origin: utils.originFromWhatsappReferral(message.referral, new Date())
    }).catch(err =>
      dbUtils.handleError(c, err, {
        service: utils.constants.SERVICE_NAME_API,
        metadata: {
          source: 'channel-runner',
          platform: utils.constants.CHANNEL_PLATFORM_WHATSAPP,
          channelId: channelRow.id,
          from,
          messageId: message.id
        }
      })
    )
  );

  return c.json({ ok: true });
};

const TEMPLATE_STATUS_FIELD = 'message_template_status_update';
const TEMPLATE_CATEGORY_FIELD = 'template_category_update';

// Meta's review of a template: its new status (or category) goes into the
// cache. One the cache doesn't know yet means the channel is synced instead.
const applyTemplateChanges = async (
  c: Context<AppEnv>,
  channelId: string,
  credentials: WhatsappCredentials,
  changes: { field?: string; value?: WhatsappWebhookValue }[]
): Promise<void> => {
  const executor = db.create(c);
  const transitions: WhatsappTemplateTransition[] = [];
  let resync = false;
  for (const { field, value } of changes) {
    if (!value?.message_template_id) continue;
    const templateId = String(value.message_template_id);
    if (field === TEMPLATE_CATEGORY_FIELD) {
      if (!value.new_category) continue;
      await executor
        .update(db.schema.channelWhatsappTemplate)
        .set({ category: value.new_category })
        .where(
          and(
            eq(db.schema.channelWhatsappTemplate.channelId, channelId),
            eq(db.schema.channelWhatsappTemplate.templateId, templateId)
          )
        );
      continue;
    }
    if (!value.event) continue;
    // A reinstated template is approved again.
    const status = value.event === 'REINSTATED' ? 'APPROVED' : value.event;
    const transition = await db.whatsappTemplates.applyWhatsappTemplateStatus(
      executor,
      channelId,
      { templateId, status, reason: value.reason ?? null }
    );
    if (transition) transitions.push(transition);
    else resync = true;
  }
  if (resync && credentials.businessAccountId) {
    transitions.push(
      ...(await db.whatsappTemplates.syncWhatsappTemplates(
        executor,
        channelId,
        credentials
      ))
    );
  }
  await notifyStoppedTemplates(c, executor, transitions);
};

const recordTeamEchoes = async (
  c: Context<AppEnv>,
  channelRow: { id: string; config: unknown },
  echoes: WhatsappEcho[]
): Promise<void> => {
  const dbInstance = db.create(c);
  for (const echo of echoes) {
    const to = await db.channels.resolveWhatsappCustomerId(dbInstance, {
      channelId: channelRow.id,
      number: echo.to,
      userId: echo.toUserId
    });
    await db.channels.recordTeamMessage(dbInstance, {
      channel: channelRow,
      externalConversationId: to,
      title: `DM · ${to}`,
      externalMessageId: echo.id,
      text: echo.text
    });
  }
};

// Has this wamid already been recorded for the channel? Scoped through the
// conversation so the lookup rides the conversationId index. Used to drop Meta's
// webhook resends (it has no x-slack-retry-num equivalent).
const isMessageAlreadyHandled = async (
  dbInstance: ReturnType<typeof db.create>,
  channelId: string,
  externalMessageId: string
): Promise<boolean> => {
  const [existing] = await dbInstance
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
        eq(db.schema.channelMessage.externalMessageId, externalMessageId)
      )
    )
    .limit(1);
  return !!existing;
};

const isPersonHandling = async (
  c: Context<AppEnv>,
  channelRow: { id: string; config: unknown },
  externalConversationId: string
): Promise<boolean> => {
  const [row] = await db
    .create(c)
    .select({ humanAt: db.schema.channelConversation.humanAt })
    .from(db.schema.channelConversation)
    .where(
      and(
        eq(db.schema.channelConversation.channelId, channelRow.id),
        inArray(
          db.schema.channelConversation.externalConversationId,
          utils.whatsappIdVariants(externalConversationId)
        )
      )
    )
    .limit(1);
  return utils.isHumanHandling(row?.humanAt, channelRow.config);
};

interface IncomingWhatsappMessage {
  // The id the customer's chat is kept under.
  from: string;
  // The id this message came with, which Meta is sure to deliver to.
  replyTo: string;
  identity: Record<string, string>;
  messageId: string;
  text: string;
  voice: BufferedVoiceNote | null;
  file: BufferedChannelFile | null;
  displayName: string;
  origin: ConversationOrigin | null;
}

const processWhatsappMessage = async (
  c: Context<AppEnv>,
  channelRow: { id: string; artifactId: string; config: unknown },
  credentials: WhatsappCredentials,
  message: IncomingWhatsappMessage
): Promise<void> => {
  // Show the user we received it (best-effort read receipt + typing bubble),
  // unless a person has the chat: they read it in the dashboard when they
  // get to it, and a bubble with no reply after it would mislead the
  // customer.
  const personHandling = await isPersonHandling(c, channelRow, message.from);
  if (!personHandling) {
    await markReadWithTyping(credentials, message.messageId);
  }

  const cleanText = message.text.trim();
  // With a person on the chat a command is kept as a plain message for them.
  const slashCommand =
    message.voice || message.file || personHandling
      ? null
      : parseSlashCommandText(cleanText);

  if (slashCommand?.name === utils.constants.BOT_COMMAND_LINK) {
    // WhatsApp Cloud API conversations are always 1:1, so a link code is never
    // exposed to anyone but the requester — no group restriction needed.
    const replyText = await startChannelLink(c, {
      provider: utils.constants.CHANNEL_PLATFORM_WHATSAPP,
      externalId: message.from,
      channelId: channelRow.id,
      displayName: message.displayName
    });
    await sendWhatsappMessage(
      c,
      channelRow.id,
      credentials,
      message.replyTo,
      message.messageId,
      replyText
    );
    return;
  }

  if (!cleanText && !slashCommand && !message.voice && !message.file) return;

  const promptMatch = slashCommand
    ? await resolveSlashPrompt(c, channelRow.artifactId, slashCommand)
    : null;

  const envelope: ChannelBufferEnvelope = {
    channelId: channelRow.id,
    platform: utils.constants.CHANNEL_PLATFORM_WHATSAPP,
    // Every WhatsApp conversation is a 1:1 keyed by the user's wa_id.
    externalConversationId: message.from,
    conversationTitle: `DM · ${message.displayName}`,
    conversationScope: utils.constants.CHANNEL_CONVERSATION_SCOPE_PRIVATE,
    externalParticipantId: message.from,
    participantDisplayName: message.displayName,
    participantMetadata:
      Object.keys(message.identity).length > 0 ? message.identity : null,
    // Quote the burst's newest message on the reply.
    delivery: { to: message.replyTo, replyToMessageId: message.messageId }
  };

  // A command is answered immediately and takes any pending text with it;
  // plain text waits for the burst to settle.
  const buffered: BufferedChannelMessage = {
    text: cleanText,
    externalMessageId: message.messageId,
    receivedAt: Date.now(),
    immediate: !!promptMatch,
    command: promptMatch,
    voice: message.voice,
    file: message.file,
    origin: message.origin
  };

  if (await bufferChannelMessage(c, channelRow.config, envelope, buffered)) {
    return;
  }

  // The buffer is unreachable: answer inline rather than drop the message.
  await runWhatsappTurnAndReply(
    c,
    channelRow,
    credentials,
    envelope,
    toRunUserMessages([buffered]),
    promptMatch
  );
};

// Called by the MessageBufferDO (through the internal ingest route) once a
// participant's burst has settled.
export const handleWhatsappDebouncedBatch = async (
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
  await runWhatsappTurnAndReply(
    c,
    channelRow,
    credentials,
    envelope,
    toRunUserMessages(messages),
    utils.batchCommand(messages)
  );
};

// Fetch an inbound media file: the id resolves to a short-lived URL, which
// takes the same token.
const downloadWhatsappMedia = async (
  credentials: WhatsappCredentials,
  mediaId: string,
  maxBytes: number = utils.VOICE_NOTE_MAX_BYTES
): Promise<{ bytes: Uint8Array; mimeType: string | null }> => {
  const auth = { Authorization: `Bearer ${credentials.accessToken}` };
  const lookup = await fetch(`${WHATSAPP_BASE}/${mediaId}`, { headers: auth });
  const info = (await lookup.json().catch(() => ({}))) as {
    url?: string;
    mime_type?: string;
    file_size?: number;
    error?: { message?: string };
  };
  if (!lookup.ok || !info.url) {
    throw new Error(
      `WhatsApp media lookup failed: ${lookup.status} ${info.error?.message || ''}`
    );
  }
  if (typeof info.file_size === 'number' && info.file_size > maxBytes) {
    throw new MediaTooLarge();
  }
  const download = await fetch(info.url, { headers: auth });
  if (!download.ok) {
    throw new Error(`WhatsApp media download failed: ${download.status}`);
  }
  return {
    bytes: await readCappedBody(download, maxBytes),
    mimeType: info.mime_type || null
  };
};

const readWhatsappDelivery = (
  envelope: ChannelBufferEnvelope
): { to: string; replyToMessageId: string | null } => {
  const delivery = envelope.delivery as {
    to?: unknown;
    replyToMessageId?: unknown;
  };
  return {
    to:
      typeof delivery.to === 'string'
        ? delivery.to
        : envelope.externalConversationId,
    replyToMessageId:
      typeof delivery.replyToMessageId === 'string'
        ? delivery.replyToMessageId
        : null
  };
};

type WhatsappPromptMatch = Awaited<ReturnType<typeof resolveSlashPrompt>>;

// Run one turn and post the reply. Shared by the inline path (commands,
// buffering disabled) and the debounced flush.
const runWhatsappTurnAndReply = async (
  c: Context<AppEnv>,
  channelRow: { id: string; metadata?: unknown },
  credentials: WhatsappCredentials,
  envelope: ChannelBufferEnvelope,
  userMessages: RunUserMessage[],
  promptMatch: WhatsappPromptMatch
): Promise<void> => {
  const { to, replyToMessageId } = readWhatsappDelivery(envelope);

  let replyText: string;
  let assistantMessageId: string | null = null;
  let attachments: ChannelAttachment[] = [];
  let sourcesFooter: string | null = null;
  let confirmationAsked = false;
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
      promptId: promptMatch?.promptId || null,
      promptArtifactId: promptMatch?.artifactPromptId ?? null,
      promptTitle: promptMatch?.promptTitle ?? null,
      promptArgs: promptMatch?.args || undefined,
      notifier: createWhatsappNotifier(credentials, to),
      locale: utils.languageFromPhoneNumber(to),
      downloadVoiceNote: (media, maxBytes) =>
        downloadWhatsappMedia(credentials, media.ref, maxBytes)
    });
    if (result.silent) return;
    replyText = result.assistantText;
    assistantMessageId = result.assistantMessageId || null;
    attachments = result.attachments;
    sourcesFooter = result.sourcesFooter;
    confirmationAsked = result.confirmation === 'asked';
  } catch (error: any) {
    const { refId } = await dbUtils.handleError(c, error, {
      service: utils.constants.SERVICE_NAME_API,
      metadata: {
        source: 'channel-runner',
        platform: utils.constants.CHANNEL_PLATFORM_WHATSAPP,
        channelId: channelRow.id,
        from: to,
        messageId: replyToMessageId
      }
    });
    replyText = utils.channelErrorNotice(
      await replyLanguage(
        db.create(c),
        {
          channelId: channelRow.id,
          externalId: envelope.externalConversationId
        },
        userMessages.map(message => message.text).reverse(),
        utils.languageFromPhoneNumber(to)
      ),
      refId
    );
  }

  const outcome = await sendWhatsappMessage(
    c,
    channelRow.id,
    credentials,
    to,
    replyToMessageId,
    replyText,
    sourcesFooter,
    confirmationAsked
  );
  await afterBotReply(c, channelRow, assistantMessageId, outcome);

  for (const attachment of attachments) {
    await sendWhatsappAttachment(
      credentials,
      to,
      replyToMessageId,
      attachment,
      c.env
    ).catch(err =>
      dbUtils.handleError(c, err, {
        service: utils.constants.SERVICE_NAME_API,
        metadata: {
          source: 'sendWhatsappAttachment',
          channelId: channelRow.id,
          from: to,
          resourceId:
            attachment.kind === 'artifact'
              ? attachment.resource.id
              : attachment.uri
        }
      })
    );
  }
};

const postWhatsapp = async (
  credentials: WhatsappCredentials,
  body: Record<string, unknown>
): Promise<{ ok: boolean; status: number; body: unknown }> => {
  const response = await fetch(
    `${WHATSAPP_BASE}/${credentials.phoneNumberId}/messages`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${credentials.accessToken}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(body)
    }
  ).catch(() => null);
  if (!response) {
    return { ok: false, status: 0, body: { error: 'network error' } };
  }
  const respBody = await response.json().catch(() => ({}));
  return { ok: response.ok, status: response.status, body: respBody };
};

// Send one (or more, when chunked) text messages. The first chunk quotes the
// user's message (context.message_id) so the reply threads onto it, mirroring
// Telegram's reply_to. Sources are appended to the final chunk as a text footer
// (WhatsApp can't render a row of URL buttons), mirroring Slack.
const sendWhatsappMessage = async (
  c: Context<AppEnv>,
  channelId: string,
  credentials: WhatsappCredentials,
  to: string,
  replyToMessageId: string | null,
  markdown: string,
  sourcesFooter?: string | null,
  confirmationAsked = false
): Promise<ChannelSendOutcome> => {
  let body = markdownToWhatsapp(markdown);
  if (sourcesFooter) {
    body = `${body}\n\n${markdownToWhatsapp(sourcesFooter)}`;
  }
  const chunks = chunkMessage(body);
  let outcome: ChannelSendOutcome = { sent: false, problem: null };

  for (let i = 0; i < chunks.length; i++) {
    const isLast = i === chunks.length - 1;
    // A confirmation question goes out with Yes/No reply buttons. An
    // interactive message's body holds at most 1,024 characters, so a longer
    // last chunk is sent as plain text and the question is answered by typing.
    const withButtons =
      isLast &&
      confirmationAsked &&
      chunks[i].length <= utils.constants.WHATSAPP_INTERACTIVE_BODY_LIMIT;
    // WhatsApp reports no locale; the number's country is the best guess.
    const labels = utils.confirmationButtonLabels(
      utils.languageFromPhoneNumber(to)
    );
    const payload: Record<string, unknown> = withButtons
      ? {
          messaging_product: 'whatsapp',
          recipient_type: 'individual',
          ...utils.whatsappRecipient(to),
          type: 'interactive',
          interactive: {
            type: 'button',
            body: { text: chunks[i] },
            action: {
              buttons: [
                {
                  type: 'reply',
                  reply: {
                    id: utils.confirmationButtonId('yes', to),
                    title: labels.yes
                  }
                },
                {
                  type: 'reply',
                  reply: {
                    id: utils.confirmationButtonId('no', to),
                    title: labels.no
                  }
                }
              ]
            }
          }
        }
      : {
          messaging_product: 'whatsapp',
          recipient_type: 'individual',
          ...utils.whatsappRecipient(to),
          type: 'text',
          text: { body: chunks[i], preview_url: false }
        };
    // Quote the user's message on the first chunk only.
    if (i === 0 && replyToMessageId) {
      payload.context = { message_id: replyToMessageId };
    }
    const result = await postWhatsapp(credentials, payload);
    if (result.ok) {
      outcome = addOutcome(outcome, { sent: true, problem: null });
    } else {
      const error = (
        result.body as {
          error?: {
            code?: number;
            message?: string;
            error_data?: { details?: string };
          };
        }
      )?.error;
      const { text } = utils.whatsappSendError(
        error?.code,
        error?.error_data?.details ?? error?.message
      );
      const problem = utils.whatsappChannelProblem(error?.code, text);
      if (problem) outcome = addOutcome(outcome, { sent: false, problem });
    }
    // The Cloud API rejects a send for reasons the user must act on (recipient
    // not in the test allow-list = 131030, expired/again token = 190, number not
    // registered, …). The turn already persisted, so a silent failure looks like
    // "saved but nothing arrived" — surface Meta's error so it's diagnosable.
    if (!result.ok) {
      await dbUtils.handleError(
        c,
        new Error(
          `WhatsApp send failed: ${result.status} ${JSON.stringify(result.body)}`
        ),
        {
          service: utils.constants.SERVICE_NAME_API,
          metadata: {
            source: 'sendWhatsappMessage',
            platform: utils.constants.CHANNEL_PLATFORM_WHATSAPP,
            channelId,
            to
          }
        }
      );
    }
  }
  return outcome;
};

const sendWhatsappAttachment = async (
  credentials: WhatsappCredentials,
  to: string,
  replyToMessageId: string | null,
  attachment: ChannelAttachment,
  env: Bindings
) => {
  const caption = attachment.caption;
  const metadata: WhatsappSendRequest = {
    accessToken: credentials.accessToken,
    phoneNumberId: credentials.phoneNumberId,
    to,
    replyToMessageId: replyToMessageId || undefined,
    caption: caption ? markdownToWhatsapp(caption).slice(0, 1024) : undefined
  };

  const handler = getResourceHandler(env);

  if (attachment.kind === 'remote-resource') {
    // A proxied (remote) resource: hand the container only the connection
    // details + resolved auth header. It reads, decodes, uploads to the Cloud
    // API's /media endpoint, and sends the file itself, so the bytes never
    // transit this worker (no 128 MiB ceiling).
    const payload: WhatsappSendRemoteResourceRequest = {
      whatsapp: metadata,
      remote: { ...attachment.remote, uri: attachment.uri }
    };
    const response = await handler.fetch(
      'http://resource-handler/whatsapp/send-remote-resource',
      {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(payload)
      }
    );
    if (!response.ok) {
      const text = await response.text().catch(() => '');
      throw new Error(
        `WhatsApp remote-resource send via container failed: ${response.status} ${text}`
      );
    }
    return;
  }

  // An artifact resource: the worker holds the bytes (R2 object or row content)
  // and posts them as multipart to the container's media upload + send flow.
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

  const response = await handler.fetch(
    'http://resource-handler/whatsapp/send',
    { method: 'POST', body: form }
  );
  if (!response.ok) {
    const text = await response.text().catch(() => '');
    throw new Error(
      `WhatsApp send via container failed: ${response.status} ${text}`
    );
  }
};

const createWhatsappNotifier = (
  credentials: WhatsappCredentials,
  to: string
): ChannelNotifier => ({
  toolStarted: async ({ toolName }) => {
    const message = utils.getToolStatusMessage(toolName);
    if (!message) return;
    await postWhatsapp(credentials, {
      messaging_product: 'whatsapp',
      recipient_type: 'individual',
      ...utils.whatsappRecipient(to),
      type: 'text',
      text: { body: `_${message}_`, preview_url: false }
    }).catch(() => undefined);
  }
});

// Mark the inbound message read and show a typing bubble while we work — the
// WhatsApp analog of Telegram's "typing" chat action. Best-effort.
const markReadWithTyping = async (
  credentials: WhatsappCredentials,
  messageId: string
): Promise<void> => {
  await postWhatsapp(credentials, {
    messaging_product: 'whatsapp',
    status: 'read',
    message_id: messageId,
    typing_indicator: { type: 'text' }
  }).catch(() => undefined);
};

// Parse a leading `/word args` out of plain message text. WhatsApp has no native
// slash-command surface, so — like the Slack/Discord text fallback — a user
// simply types `/link` (or a prompt name) into a normal message.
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
  const limit = utils.constants.WHATSAPP_MESSAGE_LIMIT;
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

const verifyWhatsappSignature = async (
  appSecret: string,
  signature: string | undefined,
  rawBody: string
): Promise<boolean> => {
  if (
    !signature ||
    !signature.startsWith(utils.constants.WHATSAPP_SIGNATURE_PREFIX)
  ) {
    return false;
  }
  const expected = `${utils.constants.WHATSAPP_SIGNATURE_PREFIX}${await utils.hmacSha256Hex(
    appSecret,
    rawBody
  )}`;
  return utils.timingSafeEqual(expected, signature);
};

// `GET /<phoneNumberId>` — confirms the access token can act for the number and
// returns its identity, used at channel-create time for the bot card + duplicate
// connection detection.
export const getWhatsappBotInfo = async (
  accessToken: string,
  phoneNumberId: string
): Promise<WhatsappBotInfo> => {
  const response = await fetch(
    `${WHATSAPP_BASE}/${phoneNumberId}?fields=display_phone_number,verified_name,id`,
    { headers: { Authorization: `Bearer ${accessToken}` } }
  );
  const data = (await response.json().catch(() => ({}))) as {
    id?: string;
    display_phone_number?: string;
    verified_name?: string;
    error?: { message?: string };
  };
  if (!response.ok || !data.id) {
    throw new Error(
      `WhatsApp phone-number lookup failed: ${data.error?.message || 'unknown'}`
    );
  }
  return {
    id: data.id,
    phoneNumberId: data.id,
    displayPhoneNumber: data.display_phone_number,
    verifiedName: data.verified_name
  };
};
