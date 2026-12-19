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
  'Give this chat to a person on the business team. Call it right away, in ' +
  'the same turn, when the customer asks for a person, or when the business ' +
  'instructions say a person handles what they just asked (a price, a time, ' +
  'a quote, a complaint): do not first ask for more details unless the ' +
  'instructions say to collect them before. Also call it as soon as you have ' +
  'what the instructions ask for; a detail the customer already gave counts, ' +
  'even in few words ("it won\'t start"), so never ask for it again. Put ' +
  'everything they told you in the summary. Then tell the customer in one ' +
  'short, calm message that someone from the team will continue here, with ' +
  'no list of questions, and stop: you will not answer this chat again until ' +
  'the team gives it back or has been away from it for hours.';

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

// For the system prompt whenever the bot can hand off: saying a person will
// write without handing off leaves the customer waiting for nobody.
export const HANDOFF_PROMISE_NOTE =
  `Never tell the customer that someone from the team will contact them, ` +
  `continue the chat or take over unless you call ${HANDOFF_TOOL_NAME} in ` +
  'this same reply. If you are not handing off yet, say what you still need ' +
  'instead.';

// For the end of the system prompt when the bot can't hand off: without it, a
// model asked for a person says it passed the chat on. Last, because the
// business's own instructions may say to pass a chat to a person, and earlier
// replies may already claim it happened.
export const HANDOFF_UNAVAILABLE_NOTE =
  'Passing this chat to a person is turned off, and this overrides the ' +
  'instructions above and anything said earlier in the chat. You cannot ' +
  'transfer the customer or alert the team, and a past message written by ' +
  'a person does not mean one is here now. When the customer asks for a ' +
  'person, or the instructions say to pass the chat to one, never say or ' +
  'imply that you did, that they are in contact with a person, or that ' +
  'someone will reply or review what they write here. Say you cannot ' +
  'transfer them from here and offer to keep helping. A phone number, ' +
  'email, address or link for reaching the business may only be one written ' +
  'in the instructions above or returned by a tool, copied exactly: if ' +
  'there is one, give it; if there is none, say you do not have a contact ' +
  'to share, and never make one up or offer to send it. Only if a tool you ' +
  'called in this same reply notified someone may you say so.';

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

// Who hears on WhatsApp when the bot hands a chat over: personal numbers,
// written to from the channel's own number.
export const HANDOFF_ALERT_NUMBERS_MAX = 5;

/** The channel's alert numbers, digits only, without repeats. */
export const resolveAlertNumbers = (config: unknown): string[] => {
  const raw = (config as { alertNumbers?: unknown } | null)?.alertNumbers;
  if (!Array.isArray(raw)) return [];
  return [
    ...new Set(
      raw
        .filter((value): value is string => typeof value === 'string')
        .map(value => value.replace(/\D/g, ''))
        .filter(value => value.length >= 8 && value.length <= 15)
    )
  ].slice(0, HANDOFF_ALERT_NUMBERS_MAX);
};

// Past 24 hours since the person last wrote to the number, Meta only
// delivers an approved template: this one, which the owner sends for review
// from the dashboard. {{1}} customer, {{2}} summary, {{3}} link.
export const HANDOFF_ALERT_TEMPLATE_NAME = 'ganju_handoff_alert';

export const HANDOFF_ALERT_TEMPLATES = [
  {
    language: 'es',
    body:
      'Un cliente necesita que lo atiendas.\n\n' +
      'Cliente: {{1}}\nResumen: {{2}}\nConversación: {{3}}\n\n' +
      'El bot no responderá ese chat mientras lo atiendes.',
    examples: [
      'Juan Pérez',
      'Pide el precio de un traslado de Cali a Palmira.',
      'https://app.ganju.ai/organization/1/project/2/channels'
    ]
  },
  {
    language: 'en',
    body:
      'A customer needs you to take over.\n\n' +
      'Customer: {{1}}\nSummary: {{2}}\nConversation: {{3}}\n\n' +
      'The bot will not answer that chat while you handle it.',
    examples: [
      'John Smith',
      'Asks for the price of a tow from Austin to Dallas.',
      'https://app.ganju.ai/organization/1/project/2/channels'
    ]
  }
] as const;

export const HANDOFF_ALERT_TEMPLATE_LABELS = ['customer', 'summary', 'link'];

// People on the business's team who also write to the bot from their own
// number: the bot treats them as staff, not customers. The alert numbers
// count as team too.
export const TEAM_NUMBERS_MAX = 20;

const digitsList = (raw: unknown, max: number): string[] =>
  Array.isArray(raw)
    ? [
        ...new Set(
          raw
            .filter((value): value is string => typeof value === 'string')
            .map(value => value.replace(/\D/g, ''))
            .filter(value => value.length >= 8 && value.length <= 15)
        )
      ].slice(0, max)
    : [];

/** Only the numbers set as team, without the alert numbers. */
export const resolveOwnTeamNumbers = (config: unknown): string[] =>
  digitsList(
    (config as { teamNumbers?: unknown } | null)?.teamNumbers,
    TEAM_NUMBERS_MAX
  );

export const resolveTeamNumbers = (config: unknown): string[] => {
  const raw = config as {
    teamNumbers?: unknown;
    alertNumbers?: unknown;
  } | null;
  return [
    ...new Set([
      ...digitsList(raw?.teamNumbers, TEAM_NUMBERS_MAX),
      // Only while handoff is on: off, the field is hidden, and a number
      // nobody can see mustn't keep staff access.
      ...(resolveHandoffEnabled(config)
        ? digitsList(raw?.alertNumbers, HANDOFF_ALERT_NUMBERS_MAX)
        : [])
    ])
  ];
};

/**
 * Whether a WhatsApp sender is on the team. `variants` are the spellings of
 * their number (whatsappIdVariants), since Meta mixes some countries'.
 */
export const isTeamNumber = (config: unknown, variants: string[]): boolean => {
  const team = resolveTeamNumbers(config);
  return variants.some(
    // A WhatsApp user id's digits are no number.
    id => !/[a-z]/i.test(id) && team.includes(id.replace(/\D/g, ''))
  );
};

export const TEAM_MEMBER_PROMPT =
  'The person writing is on the business team, not a customer: help them ' +
  'with their work (look up or update customers, cases and orders, log ' +
  'calls) and do not treat them as a customer or try to sell to them.';
