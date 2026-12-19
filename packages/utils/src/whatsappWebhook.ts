// What one WhatsApp channel takes from a webhook. A Meta app sends every
// number's events to each of its callbacks, signed with the same app secret,
// so a channel keeps only what was addressed to its own number and business
// account; otherwise another channel's bot answers its messages.

import { isWhatsappUserId } from './whatsappUserId';

export interface WhatsappWebhookChange<V> {
  field?: string;
  value?: V;
}

export interface WhatsappWebhookEnvelope<V> {
  entry?: Array<{ id?: string; changes?: Array<WhatsappWebhookChange<V>> }>;
}

export interface WhatsappAddressedValue {
  metadata?: { phone_number_id?: string };
  messages?: unknown[];
}

/**
 * The change carrying a message for this channel's number, wherever Meta put
 * it in the batch. A change that doesn't say which number it's for is kept.
 */
export const whatsappMessageChange = <V extends WhatsappAddressedValue>(
  payload: WhatsappWebhookEnvelope<V>,
  phoneNumberId: string
): V | undefined =>
  (payload.entry ?? [])
    .flatMap(entry => entry.changes ?? [])
    .find(change => {
      const value = change.value;
      if (!value?.messages?.length) return false;
      const to = value.metadata?.phone_number_id;
      return !to || to === phoneNumberId;
    })?.value;

export interface WhatsappEchoValue {
  metadata?: { phone_number_id?: string };
  message_echoes?: Array<{
    id?: string;
    to?: string;
    to_user_id?: string;
    type?: string;
    text?: { body?: string };
    image?: { caption?: string };
    video?: { caption?: string };
    document?: { caption?: string; filename?: string };
  }>;
}

export interface WhatsappEcho {
  id: string;
  // The customer's number, '' when Meta leaves it out.
  to: string;
  // Their WhatsApp user id, when Meta sends it.
  toUserId?: string;
  // What was written: the text, a caption, or the kind of file sent.
  text: string;
}

/**
 * Who a message goes to. A customer with a WhatsApp username may reach us
 * with only their business-scoped user id (like `CO.1234...`), which Meta
 * takes as `recipient`; a phone number goes in `to`.
 */
export const whatsappRecipient = (
  id: string
): { to: string } | { recipient: string } =>
  isWhatsappUserId(id) ? { recipient: id } : { to: id };

/**
 * The ways one WhatsApp number can be written. Meta keeps the old mobile
 * prefix for some countries in one place and drops it in another: Mexico
 * (52 / 521), Argentina (54 / 549) and Brazil's ninth digit (55 DD 9...). The
 * number as given comes first.
 */
export const whatsappIdVariants = (id: string): string[] => {
  const out = [id];
  if (!/^\d+$/.test(id)) return out;
  const swap = (short: string, long: string, length: number) => {
    if (id.length === length + 1 && id.startsWith(long)) {
      out.push(short + id.slice(long.length));
    } else if (id.length === length && id.startsWith(short)) {
      out.push(long + id.slice(short.length));
    }
  };
  swap('52', '521', 12);
  swap('54', '549', 12);
  if (id.startsWith('55')) {
    const area = id.slice(2, 4);
    const rest = id.slice(4);
    if (id.length === 13 && rest.startsWith('9')) {
      out.push(`55${area}${rest.slice(1)}`);
    } else if (id.length === 12) {
      out.push(`55${area}9${rest}`);
    }
  }
  return out;
};

const ECHO_CAPTIONED = ['image', 'video', 'document'] as const;
// Changes to a message already sent, not a new one.
const ECHO_SKIPPED = ['edit', 'revoke'];

/**
 * Messages the team sent from the WhatsApp Business app or WhatsApp Web on
 * this channel's number (`smb_message_echoes`, only sent for a number in
 * coexistence). Any kind counts, a voice note or a sticker as much as text,
 * since each means a person is answering. Edits and deletions are left out.
 * An echo naming no customer can't be matched to a conversation and is left
 * out too.
 */
export const whatsappEchoes = (
  payload: WhatsappWebhookEnvelope<WhatsappEchoValue>,
  phoneNumberId: string
): WhatsappEcho[] =>
  (payload.entry ?? [])
    .flatMap(entry => entry.changes ?? [])
    .filter(change => {
      if (change.field !== 'smb_message_echoes') return false;
      const to = change.value?.metadata?.phone_number_id;
      return !to || to === phoneNumberId;
    })
    .flatMap(change => change.value?.message_echoes ?? [])
    .flatMap(echo => {
      const to = echo.to || '';
      const toUserId = echo.to_user_id || '';
      if (!echo.id || (!to && !toUserId) || !echo.type) return [];
      if (ECHO_SKIPPED.includes(echo.type)) return [];
      const captioned = ECHO_CAPTIONED.find(kind => kind === echo.type);
      const text =
        echo.type === 'text'
          ? echo.text?.body?.trim()
          : captioned
            ? echo[captioned]?.caption?.trim()
            : null;
      return [
        {
          id: echo.id,
          to,
          ...(toUserId ? { toUserId } : {}),
          text: text || `[${echo.type}]`
        }
      ];
    });

/**
 * The changes with one of `fields` from this channel's business account. An
 * entry without an id, or a channel that hasn't saved its account, keeps
 * them: template events only touch the channel's own stored templates.
 */
export const whatsappAccountChanges = <V>(
  payload: WhatsappWebhookEnvelope<V>,
  businessAccountId: string | undefined,
  fields: readonly string[]
): WhatsappWebhookChange<V>[] =>
  (payload.entry ?? [])
    .filter(
      entry => !entry.id || !businessAccountId || entry.id === businessAccountId
    )
    .flatMap(entry =>
      (entry.changes ?? []).filter(
        change => !!change.field && fields.includes(change.field)
      )
    );
