// Instagram and Messenger messaging: reading the webhook's payload and
// fitting replies to Meta's limits. Both send the same `messaging` items.
// Imports nothing, so the tests can load it on their own.

export interface InstagramAttachment {
  type: string;
  url: string | null;
  // Messenger sends stickers, its thumbs-up among them, as images.
  stickerId?: string;
}

export interface InstagramMessageEvent {
  // The account (Instagram) or Page (Messenger) the event is for: the
  // channel's id on Meta.
  accountId: string;
  // The customer's Instagram-scoped id. On an echo, the one it was sent to.
  customerId: string;
  mid: string;
  text: string;
  // Sent by the account itself: by Ganju or by a person in the Instagram app.
  isEcho: boolean;
  attachments: InstagramAttachment[];
  // Set when the customer answered one of the account's stories.
  storyReply: { id: string | null; url: string | null } | null;
  timestamp: number | null;
  // On an echo, the app that sent it: absent when a person did.
  appId: string | null;
}

interface RawMessaging {
  sender?: { id?: string };
  recipient?: { id?: string };
  timestamp?: number;
  message?: {
    mid?: string;
    text?: string;
    is_echo?: boolean;
    app_id?: string | number;
    is_deleted?: boolean;
    is_unsupported?: boolean;
    is_self?: boolean;
    attachments?: Array<{
      type?: string;
      payload?: { url?: string; sticker_id?: string | number };
    }>;
    reply_to?: { mid?: string; story?: { id?: string; url?: string } };
  };
  // A tap on a button the business sent (Messenger's "Get Started" too).
  postback?: { mid?: string; title?: string; payload?: string };
}

interface RawPayload {
  object?: string;
  entry?: Array<{ id?: string | number; messaging?: RawMessaging[] }>;
}

const str = (value: unknown): string =>
  typeof value === 'string'
    ? value
    : typeof value === 'number'
      ? String(value)
      : '';

/**
 * The messages in a webhook call, one per `messaging` item, for `object`
 * ('instagram' or Messenger's 'page'). Deleted, unsupported and self-sent
 * ones are left out; reactions and reads carry no `message` and are left out
 * too. A button tap is read as its title on Messenger only.
 */
export const metaMessageEvents = (
  payload: unknown,
  object: 'instagram' | 'page'
): InstagramMessageEvent[] => {
  const body = payload as RawPayload | null;
  if (!body || body.object !== object || !Array.isArray(body.entry)) {
    return [];
  }
  const events: InstagramMessageEvent[] = [];
  for (const entry of body.entry) {
    const accountId = str(entry?.id);
    if (!accountId || !Array.isArray(entry.messaging)) continue;
    for (const item of entry.messaging) {
      const tap = object === 'page' ? item?.postback : undefined;
      if (tap && !item?.message) {
        const tapMid = str(tap.mid);
        const tapper = str(item.sender?.id);
        const title = str(tap.title) || str(tap.payload);
        if (!tapMid || !tapper || tapper === accountId || !title) continue;
        events.push({
          accountId,
          customerId: tapper,
          mid: tapMid,
          text: title,
          isEcho: false,
          attachments: [],
          storyReply: null,
          timestamp: typeof item.timestamp === 'number' ? item.timestamp : null,
          appId: null
        });
        continue;
      }
      const message = item?.message;
      const mid = str(message?.mid);
      if (!message || !mid) continue;
      if (message.is_deleted || message.is_unsupported || message.is_self) {
        continue;
      }
      const isEcho = message.is_echo === true;
      // An echo goes from the account to the customer; a message the other way.
      const customerId = str(isEcho ? item.recipient?.id : item.sender?.id);
      if (!customerId || customerId === accountId) continue;
      const story = message.reply_to?.story;
      events.push({
        accountId,
        customerId,
        mid,
        text: str(message.text),
        isEcho,
        attachments: (message.attachments ?? [])
          .filter(a => !!a && typeof a.type === 'string')
          .map(a => {
            const stickerId = str(a.payload?.sticker_id);
            return {
              type: a.type!,
              url: str(a.payload?.url) || null,
              ...(stickerId ? { stickerId } : {})
            };
          }),
        storyReply: story
          ? { id: str(story.id) || null, url: str(story.url) || null }
          : null,
        timestamp: typeof item.timestamp === 'number' ? item.timestamp : null,
        appId: str(message.app_id) || null
      });
    }
  }
  return events;
};

export const instagramMessageEvents = (
  payload: unknown
): InstagramMessageEvent[] => metaMessageEvents(payload, 'instagram');

// On a message the customer unsent: when. Its text and file are gone.
export const CHANNEL_MESSAGE_UNSENT_KEY = 'unsent' as const;

export interface InstagramUnsentEvent {
  accountId: string;
  customerId: string;
  mid: string;
}

/** The messages a customer unsent, which Instagram reports as deleted. */
export const instagramUnsentEvents = (
  payload: unknown
): InstagramUnsentEvent[] => {
  const body = payload as RawPayload | null;
  if (!body || body.object !== 'instagram' || !Array.isArray(body.entry)) {
    return [];
  }
  const events: InstagramUnsentEvent[] = [];
  for (const entry of body.entry) {
    const accountId = str(entry?.id);
    if (!accountId || !Array.isArray(entry.messaging)) continue;
    for (const item of entry.messaging) {
      const message = item?.message;
      const mid = str(message?.mid);
      const customerId = str(item?.sender?.id);
      if (
        message?.is_deleted !== true ||
        message.is_echo === true ||
        !mid ||
        !customerId ||
        customerId === accountId
      ) {
        continue;
      }
      events.push({ accountId, customerId, mid });
    }
  }
  return events;
};

export const messengerMessageEvents = (
  payload: unknown
): InstagramMessageEvent[] => metaMessageEvents(payload, 'page');

/**
 * What a webhook call carries, as key names only (never a text or an id), to
 * log the calls no message was read from.
 */
export const instagramPayloadShape = (payload: unknown): string[] => {
  const keys = (value: unknown): string[] =>
    value && typeof value === 'object' ? Object.keys(value).sort() : [];
  const body = payload as { object?: unknown; entry?: unknown } | null;
  if (!body || !Array.isArray(body.entry)) return [`no entry: ${keys(body)}`];
  return body.entry.flatMap(
    (entry: { messaging?: unknown; changes?: unknown } | null) => {
      const shapes: string[] = [];
      if (Array.isArray(entry?.messaging)) {
        for (const item of entry.messaging) {
          const message = (item as { message?: unknown } | null)?.message;
          shapes.push(
            `messaging(${keys(item)})${message ? ` message(${keys(message)})` : ''}`
          );
        }
      }
      if (Array.isArray(entry?.changes)) {
        for (const change of entry.changes) {
          const { field, value } = (change ?? {}) as {
            field?: unknown;
            value?: unknown;
          };
          shapes.push(`change ${String(field)}(${keys(value)})`);
        }
      }
      return shapes.length > 0 ? shapes : [`entry(${keys(entry)})`];
    }
  );
};

const utf8 = new TextEncoder();
const byteLength = (text: string) => utf8.encode(text).length;

// The longest start of `text` within `maxBytes`, never splitting a character.
const fitBytes = (text: string, maxBytes: number): number => {
  let bytes = 0;
  let index = 0;
  for (const char of text) {
    const size = byteLength(char);
    if (bytes + size > maxBytes) break;
    bytes += size;
    index += char.length;
  }
  return index;
};

/**
 * Split a reply into messages of at most `maxBytes` UTF-8 bytes, at a
 * paragraph, line or word break when one is in the second half of the piece.
 */
export const splitByBytes = (text: string, maxBytes: number): string[] => {
  if (!text) return [];
  const chunks: string[] = [];
  let remaining = text;
  while (byteLength(remaining) > maxBytes) {
    const fit = fitBytes(remaining, maxBytes);
    const head = remaining.slice(0, fit);
    let cut = head.lastIndexOf('\n\n');
    if (cut < fit / 2) cut = head.lastIndexOf('\n');
    if (cut < fit / 2) cut = head.lastIndexOf(' ');
    if (cut < fit / 2) cut = fit;
    const piece = remaining.slice(0, cut).trimEnd();
    if (piece) chunks.push(piece);
    remaining = remaining.slice(cut).trimStart();
  }
  if (remaining) chunks.push(remaining);
  return chunks;
};
