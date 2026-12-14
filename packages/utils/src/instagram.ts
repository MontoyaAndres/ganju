// Instagram messaging (Instagram API with Instagram Login): reading the
// webhook's payload and fitting replies to Meta's limits. Imports nothing, so
// the tests can load it on their own.

export interface InstagramAttachment {
  type: string;
  url: string | null;
}

export interface InstagramMessageEvent {
  // The professional account the event is for: the channel's account id.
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
}

interface RawMessaging {
  sender?: { id?: string };
  recipient?: { id?: string };
  timestamp?: number;
  message?: {
    mid?: string;
    text?: string;
    is_echo?: boolean;
    is_deleted?: boolean;
    is_unsupported?: boolean;
    is_self?: boolean;
    attachments?: Array<{ type?: string; payload?: { url?: string } }>;
    reply_to?: { mid?: string; story?: { id?: string; url?: string } };
  };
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
 * The messages in a webhook call, one per `messaging` item. Deleted,
 * unsupported and self-sent ones are left out; reactions, reads and postbacks
 * carry no `message` and are left out too.
 */
export const instagramMessageEvents = (
  payload: unknown
): InstagramMessageEvent[] => {
  const body = payload as RawPayload | null;
  if (!body || body.object !== 'instagram' || !Array.isArray(body.entry)) {
    return [];
  }
  const events: InstagramMessageEvent[] = [];
  for (const entry of body.entry) {
    const accountId = str(entry?.id);
    if (!accountId || !Array.isArray(entry.messaging)) continue;
    for (const item of entry.messaging) {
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
          .map(a => ({ type: a.type!, url: str(a.payload?.url) || null })),
        storyReply: story
          ? { id: str(story.id) || null, url: str(story.url) || null }
          : null,
        timestamp: typeof item.timestamp === 'number' ? item.timestamp : null
      });
    }
  }
  return events;
};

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
