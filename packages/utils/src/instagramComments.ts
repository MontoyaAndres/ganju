// Comment-to-DM on Instagram: reading comment events, the owner's rules, and
// whether a comment matches them. Imports nothing, so the tests can load it
// on their own.

// On the message sent to someone who commented: its source, and the comment.
export const CHANNEL_MESSAGE_SOURCE_COMMENT = 'comment' as const;

export const COMMENT_KEYWORDS_MAX = 20;
export const COMMENT_KEYWORD_MAX = 50;
// One Instagram message: the private reply can't be split in two.
export const COMMENT_MESSAGE_MAX_BYTES = 1000;
export const COMMENT_PUBLIC_REPLY_MAX = 300;
export const COMMENT_DAILY_LIMIT_DEFAULT = 500;
export const COMMENT_DAILY_LIMIT_MAX = 5000;

export interface CommentReplyConfig {
  enabled: boolean;
  // Any comment, whatever it says; the keywords are ignored.
  everyComment: boolean;
  keywords: string[];
  // The private message.
  message: string;
  // Posted under the comment once the message went out; empty for none.
  publicReply: string;
  // Private messages the channel sends this way in 24 hours.
  dailyLimit: number;
}

const text = (value: unknown): string =>
  typeof value === 'string' ? value.trim() : '';

/** The channel's comment-to-DM settings, with the defaults filled in. */
export const resolveCommentReply = (config: unknown): CommentReplyConfig => {
  const raw = ((config as { commentReply?: unknown } | null)?.commentReply ??
    {}) as Partial<Record<keyof CommentReplyConfig, unknown>>;
  const limit = raw.dailyLimit;
  return {
    enabled: raw.enabled === true,
    everyComment: raw.everyComment === true,
    keywords: Array.isArray(raw.keywords)
      ? raw.keywords.map(text).filter(Boolean)
      : [],
    message: text(raw.message),
    publicReply: text(raw.publicReply),
    dailyLimit:
      typeof limit === 'number' && Number.isInteger(limit) && limit > 0
        ? Math.min(limit, COMMENT_DAILY_LIMIT_MAX)
        : COMMENT_DAILY_LIMIT_DEFAULT
  };
};

const words = (value: string): string =>
  value
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();

/**
 * The first keyword the comment has, as whole words, in any case and with or
 * without accents: "menu" is in "¿Me pasas el MENÚ?" but not in "menudo". A
 * keyword with no letters or digits (an emoji) matches anywhere.
 */
export const matchedCommentKeyword = (
  comment: string,
  keywords: string[]
): string | null => {
  const said = ` ${words(comment)} `;
  for (const keyword of keywords) {
    const wanted = words(keyword);
    const found = wanted
      ? said.includes(` ${wanted} `)
      : !!keyword.trim() && comment.includes(keyword.trim());
    if (found) return keyword;
  }
  return null;
};

export interface InstagramCommentEvent {
  // The professional account the event is for: the channel's account id.
  accountId: string;
  commentId: string;
  // Who commented.
  fromId: string;
  username: string;
  text: string;
  mediaId: string | null;
  // A reply under another comment.
  isReply: boolean;
}

const id = (value: unknown): string =>
  typeof value === 'string'
    ? value
    : typeof value === 'number'
      ? String(value)
      : '';

/**
 * The comments in a webhook call. Meta documents two shapes for the same
 * event, `entry.changes[]` and `field`/`value` on the entry itself, and two
 * names for the comment's id: all are read.
 */
export const instagramCommentEvents = (
  payload: unknown
): InstagramCommentEvent[] => {
  const body = payload as { object?: unknown; entry?: unknown } | null;
  if (!body || body.object !== 'instagram' || !Array.isArray(body.entry)) {
    return [];
  }
  const events: InstagramCommentEvent[] = [];
  for (const entry of body.entry as Array<Record<string, unknown> | null>) {
    const accountId = id(entry?.id);
    if (!entry || !accountId) continue;
    const changes = Array.isArray(entry.changes) ? entry.changes : [entry];
    for (const change of changes as Array<Record<string, unknown> | null>) {
      if (change?.field !== 'comments') continue;
      const value = (change.value ?? {}) as {
        id?: unknown;
        comment_id?: unknown;
        parent_id?: unknown;
        text?: unknown;
        from?: { id?: unknown; username?: unknown };
        media?: { id?: unknown };
      };
      const commentId = id(value.id) || id(value.comment_id);
      const fromId = id(value.from?.id);
      if (!commentId || !fromId) continue;
      events.push({
        accountId,
        commentId,
        fromId,
        username: id(value.from?.username),
        text: id(value.text),
        mediaId: id(value.media?.id) || null,
        isReply: !!id(value.parent_id)
      });
    }
  }
  return events;
};
