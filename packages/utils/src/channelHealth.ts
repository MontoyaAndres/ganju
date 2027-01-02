// A channel that can't send at all (a revoked token, a blocked or unpaid
// WhatsApp account) leaves every customer without an answer, and nobody sees
// it from the phone. The problem is kept on the channel's metadata until a
// send works again; the admins get one email per problem.
//
// Imports nothing, so the tests can load it on their own.

export const CHANNEL_PROBLEM_KEY = 'problem';

// On a bot reply the customer never saw: `true` when a person on the team
// answered first, this value when the platform refused to deliver it.
export const CHANNEL_MESSAGE_NOT_SENT_KEY = 'notSent';
export const CHANNEL_MESSAGE_NOT_DELIVERED = 'failed';
// Refused because the bot may not write in that chat, which only the owner
// can change on the platform.
export const CHANNEL_MESSAGE_NO_PERMISSION = 'no_permission';

export const CHANNEL_NOT_RECEIVING = 'not_receiving' as const;

// What the owner has to do: the dashboard words each one in their language.
export type ChannelProblemKind =
  | 'token'
  | 'permission'
  | 'blocked'
  | 'unregistered'
  // Sends still work, but the platform posts no messages: only connecting
  // again fixes it, so a working send doesn't clear it.
  | typeof CHANNEL_NOT_RECEIVING;

export interface ChannelProblemFound {
  kind: ChannelProblemKind;
  // The platform's reason in English, for the email and the logs.
  text: string;
}

export interface ChannelProblem extends ChannelProblemFound {
  at: string;
  // When the admins were emailed; null until the alert job runs.
  notifiedAt: string | null;
}

// Meta errors that stop every message, not one customer's. A payment
// problem (131042) only stops templates and a quality limit (131048) lifts
// on its own, so replies still go out: flagging those would email the
// admins again each time a reply cleared the flag.
const WHATSAPP_CHANNEL_CODES: Record<number, ChannelProblemKind> = {
  10: 'permission',
  190: 'token',
  200: 'permission',
  368: 'blocked',
  131005: 'token',
  131031: 'blocked',
  133010: 'unregistered'
};

export const whatsappChannelProblem = (
  code: number | undefined,
  text: string
): ChannelProblemFound | null => {
  const kind = code !== undefined ? WHATSAPP_CHANNEL_CODES[code] : undefined;
  return kind ? { kind, text: `WhatsApp: ${text}` } : null;
};

// Messenger uses 10 and 200 both for a Page that lost the permission and for
// one customer who can't be written to (the closed 24 hours, a block): only
// the second comes with a subcode.
export const messengerChannelProblem = (
  error: { code?: number; error_subcode?: number; message?: string } | undefined
): ChannelProblemFound | null => {
  const again = 'Connect the Page again with Connect with Facebook.';
  if (error?.code === 190) {
    return {
      kind: 'token',
      text: `Messenger: ${error.message ?? 'the access was removed or expired.'} ${again}`
    };
  }
  const refused =
    error?.code === 230 ||
    ((error?.code === 10 || error?.code === 200) && !error.error_subcode);
  return refused
    ? {
        kind: 'permission',
        text: `Messenger: ${error?.message ?? "Ganju isn't allowed to answer this Page's messages."} ${again}`
      }
    : null;
};

export const TELEGRAM_TOKEN_PROBLEM: ChannelProblemFound = {
  kind: 'token',
  text: 'Telegram rejected the bot token: it was revoked or replaced in BotFather.'
};

// Slack's errors when the token no longer works for the workspace.
const SLACK_TOKEN_ERRORS = new Set([
  'invalid_auth',
  'not_authed',
  'token_revoked',
  'token_expired',
  'account_inactive'
]);

export const slackChannelProblem = (
  error: unknown
): ChannelProblemFound | null =>
  typeof error === 'string' && SLACK_TOKEN_ERRORS.has(error)
    ? {
        kind: 'token',
        text: `Slack rejected the bot token (${error}): the app was removed or its token revoked.`
      }
    : null;

export const DISCORD_TOKEN_PROBLEM: ChannelProblemFound = {
  kind: 'token',
  text: 'Discord rejected the bot token: it was reset in the Developer Portal.'
};

const KINDS = new Set<string>([
  'token',
  'permission',
  'blocked',
  'unregistered',
  CHANNEL_NOT_RECEIVING
]);

export const readChannelProblem = (
  metadata: unknown
): ChannelProblem | null => {
  const raw = (metadata as Record<string, unknown> | null)?.[
    CHANNEL_PROBLEM_KEY
  ] as Partial<ChannelProblem> | undefined;
  if (!raw || typeof raw.text !== 'string' || !raw.text) return null;
  return {
    kind:
      typeof raw.kind === 'string' && KINDS.has(raw.kind) ? raw.kind : 'token',
    text: raw.text,
    at: typeof raw.at === 'string' ? raw.at : '',
    notifiedAt: typeof raw.notifiedAt === 'string' ? raw.notifiedAt : null
  };
};
