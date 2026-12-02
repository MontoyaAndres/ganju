// Where a chat came from: a click-to-WhatsApp ad or post (Meta says so on
// the first message), or a code the business put in a prefilled message (a
// site button, a Google ad: "[G-123]"). The first one is kept on the
// conversation, so a later message doesn't overwrite how the customer
// arrived.
//
// Imports nothing, so the tests can load it on their own.

// On the conversation's metadata.
export const CONVERSATION_ORIGIN_KEY = 'origin';

export interface ConversationOrigin {
  // `ad` / `post`: Meta's click-to-WhatsApp; `code`: a prefilled code.
  kind: 'ad' | 'post' | 'code';
  // The code, or the ad's or post's id.
  id: string | null;
  url: string | null;
  headline: string | null;
  // Meta's click id, for sending conversions back to the ad.
  clickId: string | null;
  at: string;
}

// Meta's `referral` on an inbound WhatsApp message.
export interface WhatsappReferral {
  source_url?: string;
  source_id?: string;
  source_type?: string;
  headline?: string;
  ctwa_clid?: string;
}

const clip = (value: unknown, max: number): string | null =>
  typeof value === 'string' && value.trim() ? value.trim().slice(0, max) : null;

export const originFromWhatsappReferral = (
  referral: WhatsappReferral | null | undefined,
  at: Date
): ConversationOrigin | null => {
  if (!referral) return null;
  const id = clip(referral.source_id, 100);
  const url = clip(referral.source_url, 500);
  if (!id && !url) return null;
  return {
    kind: referral.source_type === 'post' ? 'post' : 'ad',
    id,
    url,
    headline: clip(referral.headline, 200),
    clickId: clip(referral.ctwa_clid, 300),
    at: at.toISOString()
  };
};

// A code in square brackets, the way a prefilled message carries it:
// "Hola, quiero una cotización [G-123]".
const CODE = /\[([A-Za-z0-9][A-Za-z0-9_-]{0,31})\]/;

export const originFromText = (
  text: string,
  at: Date
): ConversationOrigin | null => {
  const match = CODE.exec(text);
  if (!match) return null;
  return {
    kind: 'code',
    id: match[1],
    url: null,
    headline: null,
    clickId: null,
    at: at.toISOString()
  };
};

export const readConversationOrigin = (
  metadata: unknown
): ConversationOrigin | null => {
  const raw = (metadata as Record<string, unknown> | null)?.[
    CONVERSATION_ORIGIN_KEY
  ] as Partial<ConversationOrigin> | undefined;
  if (
    !raw ||
    (raw.kind !== 'ad' && raw.kind !== 'post' && raw.kind !== 'code')
  ) {
    return null;
  }
  return {
    kind: raw.kind,
    id: clip(raw.id, 100),
    url: clip(raw.url, 500),
    headline: clip(raw.headline, 200),
    clickId: clip(raw.clickId, 300),
    at: typeof raw.at === 'string' ? raw.at : ''
  };
};

/** One line for the bot: how this customer first reached the business. */
export const formatOriginPrompt = (origin: ConversationOrigin): string => {
  const what =
    origin.kind === 'code'
      ? `a link or button${origin.id ? ` with the code ${origin.id}` : ''}`
      : `a WhatsApp ${origin.kind}${origin.headline ? ` ("${origin.headline}")` : ''}${origin.id ? ` with id ${origin.id}` : ''}`;
  // Any bracketed word in a first message is read as a code, an order
  // number included, so the customer's own question about it still wins.
  const tag =
    origin.kind === 'code' && origin.id
      ? ` The "[${origin.id}]" in their first message is most likely that link's tracking tag: don't look it up or bring it up, unless the customer asks about it.`
      : '';
  return `This customer first wrote from ${what}.${tag} Tools that save the customer's details get it on their own; don't ask the customer where they came from.`;
};

/** A short label for the dashboard. */
export const originLabel = (origin: ConversationOrigin): string =>
  origin.kind === 'code'
    ? (origin.id ?? '')
    : origin.headline || origin.id || origin.url || origin.kind;
