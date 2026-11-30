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
