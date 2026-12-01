// Who answers one chat: the bot, or a person on the business's team. A chat
// passes to a person when someone on the team writes in it (from the WhatsApp
// Business app or WhatsApp Web on the same number) or when the owner pauses
// the bot there. It goes back to the bot when the team sends the handback
// keyword, when the owner says so, or after some hours with no word from the
// team, so a chat nobody closed doesn't stay unanswered for good.
//
// Imports nothing, so the tests can load it on their own.

export const HANDBACK_AFTER_HOURS_DEFAULT = 12;
export const HANDBACK_AFTER_HOURS_MAX = 168;
export const HANDBACK_KEYWORD_DEFAULT = '#bot';
export const HANDBACK_KEYWORD_MAX = 32;

// The `source` on a message a person on the team wrote.
export const CHANNEL_MESSAGE_SOURCE_TEAM = 'team' as const;

export const resolveHandbackAfterHours = (config: unknown): number => {
  const raw = (config as { handbackAfterHours?: unknown } | null)
    ?.handbackAfterHours;
  if (typeof raw !== 'number' || !Number.isInteger(raw) || raw < 1) {
    return HANDBACK_AFTER_HOURS_DEFAULT;
  }
  return Math.min(raw, HANDBACK_AFTER_HOURS_MAX);
};

export const resolveHandbackKeyword = (config: unknown): string => {
  const raw = (config as { handbackKeyword?: unknown } | null)?.handbackKeyword;
  return typeof raw === 'string' && raw.trim()
    ? raw.trim()
    : HANDBACK_KEYWORD_DEFAULT;
};

export const isHandbackKeyword = (text: string, config: unknown): boolean =>
  text.trim().toLowerCase() === resolveHandbackKeyword(config).toLowerCase();

/**
 * Whether a person is handling the chat now. `humanAt` is when the team last
 * wrote in it (or the owner paused the bot there); null means the bot has it.
 */
export const isHumanHandling = (
  humanAt: Date | string | null | undefined,
  config: unknown,
  now = Date.now()
): boolean => {
  if (!humanAt) return false;
  const at = typeof humanAt === 'string' ? Date.parse(humanAt) : +humanAt;
  if (Number.isNaN(at)) return false;
  return now - at < resolveHandbackAfterHours(config) * 60 * 60 * 1000;
};

// The bot's own tool for giving a private chat to a person on the team. Off
// unless the owner turns it on: a bot that hands off on its own needs
// someone ready to answer.
export const HANDOFF_TOOL_NAME = 'hand-to-person';
export const HANDOFF_SUMMARY_MAX = 1000;
// On the conversation's metadata: when the bot handed off and why.
export const HANDOFF_METADATA_KEY = 'handoff';

export const resolveHandoffEnabled = (config: unknown): boolean =>
  (config as { handoff?: unknown } | null)?.handoff === true;

export const HANDOFF_TOOL_DESCRIPTION =
  'Give this chat to a person on the business team. Call it when the ' +
  'customer asks for a person, when the business instructions say a person ' +
  'handles something (a price, a quote, a complaint), or when you have ' +
  'collected what the instructions ask for before a person takes over. ' +
  'After calling it, tell the customer in one short message that someone ' +
  'from the team will continue here, and stop: you will not answer this chat ' +
  'again until the team gives it back or has been away from it for hours.';

export const HANDOFF_TOOL_SCHEMA: Record<string, unknown> = {
  type: 'object',
  properties: {
    summary: {
      type: 'string',
      description:
        'For the team, in the language of the business instructions: what the customer wants and everything they already told you (names, addresses, dates, details), so nobody has to ask again.'
    },
    reason: {
      type: 'string',
      description:
        'Why a person is needed, in a few words: "asked for a person", "price request", "intake finished".'
    }
  },
  required: ['summary']
};

export interface HandoffRecord {
  at: string;
  summary: string;
  reason: string | null;
}

/** The handoff the bot recorded on a conversation, if any. */
export const readHandoff = (metadata: unknown): HandoffRecord | null => {
  const raw = (metadata as Record<string, unknown> | null)?.[
    HANDOFF_METADATA_KEY
  ] as Partial<HandoffRecord> | undefined;
  if (!raw || typeof raw.summary !== 'string' || typeof raw.at !== 'string') {
    return null;
  }
  return {
    at: raw.at,
    summary: raw.summary,
    reason: typeof raw.reason === 'string' ? raw.reason : null
  };
};

/** The tool's arguments, cleaned; null when there is no summary. */
export const parseHandoffArgs = (
  args: unknown
): { summary: string; reason: string | null } | null => {
  const input = (args ?? {}) as { summary?: unknown; reason?: unknown };
  const summary =
    typeof input.summary === 'string'
      ? input.summary.trim().slice(0, HANDOFF_SUMMARY_MAX)
      : '';
  if (!summary) return null;
  const reason =
    typeof input.reason === 'string' && input.reason.trim()
      ? input.reason.trim().slice(0, 200)
      : null;
  return { summary, reason };
};
