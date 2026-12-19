// Broadcasts: one message to many customers of a project, now, once at a
// time, or every day or week. What a broadcast is, how each customer is
// reached (a normal message, a WhatsApp template, or skipped and why), and
// when it runs next. The database and the queue do the rest.
import {
  DATA_SCHEDULE_CATCH_UP_MS,
  nextDue,
  normaliseClock,
  previousDue
} from './dataSchedules';
import type { DataScheduleClock } from './dataSchedules';
import { DataError } from './dataTypes';
import { isWhatsappUserId } from './whatsappUserId';

export const BROADCAST_MAX_RUNS_PER_DAY = 5;
export const BROADCAST_MAX_REPEATING = 5;
// Recipients per queue message.
export const BROADCAST_BATCH = 20;
// A repeating broadcast whose runs fail this many times in a row turns off.
export const BROADCAST_FAILS_TO_STOP = 3;
export const BROADCAST_TEXT_MAX = 4000;
export const BROADCAST_ACTIVE_DAYS_MAX = 365;

/** Who gets it: everyone who wrote, or the ids in a table of the database. */
export type BroadcastAudience =
  | { kind: 'everyone'; activeDays?: number | null }
  | {
      kind: 'table';
      table: string;
      // A customer's participant id: participant_id on a customer-scoped
      // table, or a column a function filled with it.
      idColumn: string;
      // The same filters as the Rows tab and data-query.
      where?: Record<string, unknown> | null;
    };

/** What goes out: a fixed message, or the next row of a table. */
export type BroadcastContent =
  | { kind: 'fixed'; text: string; resourceId?: string | null }
  | {
      kind: 'rotate';
      table: string;
      // id, or a unique column: the next row is the first after the last.
      orderColumn: string;
      textColumn: string;
      // A file column, so each row can bring its own picture.
      resourceColumn?: string | null;
      whenDone: 'restart' | 'stop';
    };

/**
 * The WhatsApp template for customers outside the 24-hour window. Each param
 * is fixed text, "{{name}}" for the customer's name, or "{{text}}" for the
 * message's text (a rotating row's).
 */
export interface BroadcastTemplate {
  name: string;
  language: string;
  params: string[];
}

/** When: null is "now"; once at a moment; or every day or week. */
export type BroadcastSchedule =
  | null
  | { once: string }
  | { every: 'day' | 'week'; at: string; days?: string[] | null };

export interface BroadcastInput {
  name: string;
  channelIds: string[];
  audience: BroadcastAudience;
  content: BroadcastContent;
  template?: BroadcastTemplate | null;
  schedule: BroadcastSchedule;
}

const isObject = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === 'object' && !Array.isArray(value);

const IDENTIFIER = /^[a-z][a-z0-9_]{0,62}$/;

const identifier = (value: unknown, label: string): string => {
  if (typeof value !== 'string' || !IDENTIFIER.test(value)) {
    throw new DataError(`${label} is a column or table name.`);
  }
  return value;
};

const text = (value: unknown, label: string, max: number): string => {
  if (typeof value !== 'string' || !value.trim()) {
    throw new DataError(`${label} is required.`);
  }
  if (value.length > max) {
    throw new DataError(`${label} is at most ${max} characters.`);
  }
  return value.trim();
};

/** A broadcast as saved, checked. Tables and columns are checked against the database when it runs. */
export const normaliseBroadcast = (input: unknown): BroadcastInput => {
  if (!isObject(input)) throw new DataError('A broadcast is an object.');
  const name = text(input.name, '"name"', 120);
  const channelIds = input.channelIds;
  if (
    !Array.isArray(channelIds) ||
    channelIds.length === 0 ||
    channelIds.length > 20 ||
    !channelIds.every(id => typeof id === 'string' && id.length <= 100)
  ) {
    throw new DataError('"channelIds" lists the channels it goes out on.');
  }

  const a = input.audience;
  let audience: BroadcastAudience;
  if (isObject(a) && a.kind === 'everyone') {
    const days = a.activeDays;
    if (
      days !== undefined &&
      days !== null &&
      (typeof days !== 'number' ||
        !Number.isInteger(days) ||
        days < 1 ||
        days > BROADCAST_ACTIVE_DAYS_MAX)
    ) {
      throw new DataError(
        `"audience.activeDays" is 1 to ${BROADCAST_ACTIVE_DAYS_MAX}.`
      );
    }
    audience = { kind: 'everyone', activeDays: days ?? null };
  } else if (isObject(a) && a.kind === 'table') {
    if (a.where !== undefined && a.where !== null && !isObject(a.where)) {
      throw new DataError('"audience.where" is a filter object.');
    }
    audience = {
      kind: 'table',
      table: identifier(a.table, '"audience.table"'),
      idColumn: identifier(a.idColumn, '"audience.idColumn"'),
      where: (a.where as Record<string, unknown> | undefined) ?? null
    };
  } else {
    throw new DataError(
      '"audience" is { "kind": "everyone" } or { "kind": "table", "table", "idColumn", "where"? }.'
    );
  }

  const c = input.content;
  let content: BroadcastContent;
  if (isObject(c) && c.kind === 'fixed') {
    content = {
      kind: 'fixed',
      text: text(c.text, '"content.text"', BROADCAST_TEXT_MAX),
      resourceId:
        typeof c.resourceId === 'string' && c.resourceId ? c.resourceId : null
    };
  } else if (isObject(c) && c.kind === 'rotate') {
    if (c.whenDone !== 'restart' && c.whenDone !== 'stop') {
      throw new DataError('"content.whenDone" is "restart" or "stop".');
    }
    content = {
      kind: 'rotate',
      table: identifier(c.table, '"content.table"'),
      orderColumn:
        c.orderColumn === undefined || c.orderColumn === null
          ? 'id'
          : identifier(c.orderColumn, '"content.orderColumn"'),
      textColumn: identifier(c.textColumn, '"content.textColumn"'),
      resourceColumn:
        c.resourceColumn === undefined || c.resourceColumn === null
          ? null
          : identifier(c.resourceColumn, '"content.resourceColumn"'),
      whenDone: c.whenDone
    };
  } else {
    throw new DataError(
      '"content" is { "kind": "fixed", "text", "resourceId"? } or { "kind": "rotate", "table", "textColumn", "orderColumn"?, "resourceColumn"?, "whenDone" }.'
    );
  }

  let template: BroadcastTemplate | null = null;
  const t = input.template;
  if (t !== undefined && t !== null) {
    if (!isObject(t)) {
      throw new DataError('"template" is { "name", "language", "params" }.');
    }
    const params = t.params ?? [];
    if (
      !Array.isArray(params) ||
      params.length > 20 ||
      !params.every(p => typeof p === 'string' && p.length <= 1024)
    ) {
      throw new DataError('"template.params" is a list of texts.');
    }
    template = {
      name: text(t.name, '"template.name"', 512),
      language: text(t.language, '"template.language"', 20),
      params: params as string[]
    };
  }

  return {
    name,
    channelIds: [...new Set(channelIds as string[])],
    audience,
    content,
    template,
    schedule: normaliseSchedule(input.schedule)
  };
};

export const normaliseSchedule = (value: unknown): BroadcastSchedule => {
  if (value === undefined || value === null) return null;
  if (!isObject(value)) {
    throw new DataError(
      '"schedule" is null (now), { "once" } or { "every", "at", "days"? }.'
    );
  }
  if ('once' in value) {
    const at = typeof value.once === 'string' ? new Date(value.once) : null;
    if (!at || Number.isNaN(at.getTime())) {
      throw new DataError('"schedule.once" is a date and time.');
    }
    return { once: at.toISOString() };
  }
  const clock = normaliseClock(value);
  return clock.every === 'week'
    ? { every: 'week', at: clock.at, days: clock.days }
    : { every: 'day', at: clock.at };
};

const clockOf = (
  schedule: Exclude<BroadcastSchedule, null | { once: string }>
): DataScheduleClock => ({
  every: schedule.every,
  at: schedule.at,
  days:
    schedule.every === 'week'
      ? ((schedule.days ?? ['mon']) as DataScheduleClock['days'])
      : null
});

export const isRepeating = (
  schedule: BroadcastSchedule
): schedule is Exclude<BroadcastSchedule, null | { once: string }> =>
  !!schedule && 'every' in schedule;

/**
 * The next time it runs after `now`, for saving or turning one on: the
 * moment for "once" while it is still ahead (a past one is never armed
 * again, or editing a broadcast that already went out would send it twice),
 * the next due time for a repeat, now for "now".
 */
export const broadcastNextRun = (
  schedule: BroadcastSchedule,
  now: Date,
  timeZone?: string
): Date | null => {
  if (schedule === null) return now;
  if ('once' in schedule) {
    const at = new Date(schedule.once);
    return at.getTime() > now.getTime() ? at : null;
  }
  return nextDue(clockOf(schedule), now, timeZone);
};

/**
 * What the minute's check does with a due broadcast: run it, or skip a due
 * time missed by more than 6 hours (the next one is still set).
 */
export const broadcastDueStep = (
  schedule: BroadcastSchedule,
  dueAt: Date,
  now: Date
): 'run' | 'skip' =>
  now.getTime() - dueAt.getTime() <= DATA_SCHEDULE_CATCH_UP_MS ? 'run' : 'skip';

/** For a repeat, the latest due time not after `now` (for "turned on counts from then"). */
export const broadcastPreviousDue = (
  schedule: BroadcastSchedule,
  now: Date,
  timeZone?: string
): Date | null =>
  isRepeating(schedule) ? previousDue(clockOf(schedule), now, timeZone) : null;

// Not delivered by Meta: Marketing templates to US numbers. +1 is shared
// with Canada and the Caribbean, so their area codes are left out.
const NANP_NOT_US = new Set([
  // Canada
  '204',
  '226',
  '236',
  '249',
  '250',
  '257',
  '263',
  '289',
  '306',
  '343',
  '354',
  '365',
  '367',
  '368',
  '382',
  '387',
  '403',
  '416',
  '418',
  '428',
  '431',
  '437',
  '438',
  '450',
  '460',
  '468',
  '474',
  '506',
  '514',
  '519',
  '548',
  '579',
  '581',
  '584',
  '587',
  '600',
  '604',
  '613',
  '639',
  '647',
  '672',
  '683',
  '705',
  '709',
  '742',
  '753',
  '778',
  '780',
  '782',
  '807',
  '819',
  '825',
  '867',
  '873',
  '879',
  '902',
  '905',
  '942',
  // The Caribbean and Bermuda
  '242',
  '246',
  '264',
  '268',
  '284',
  '345',
  '441',
  '473',
  '649',
  '658',
  '664',
  '721',
  '758',
  '767',
  '784',
  '809',
  '829',
  '849',
  '868',
  '869',
  '876'
]);

/** A WhatsApp id (digits, country code first) on a US number. */
export const isUsWhatsappNumber = (waId: string): boolean => {
  if (isWhatsappUserId(waId)) return waId.startsWith('US.');
  const digits = waId.replace(/\D/g, '');
  return (
    digits.length === 11 &&
    digits.startsWith('1') &&
    !NANP_NOT_US.has(digits.slice(1, 4))
  );
};

export type BroadcastSkipReason =
  | 'opted_out'
  // WhatsApp, outside the window, and no template chosen.
  | 'no_template'
  // Meta doesn't deliver Marketing templates to US numbers.
  | 'us_marketing'
  // Discord takes only an opt-in list.
  | 'discord_needs_list'
  // Never wrote privately, so there is no chat to write in.
  | 'no_chat'
  // An id in the table that isn't a customer of the chosen channels.
  | 'not_on_channels'
  // Instagram: no templates, so only customers inside the 24 hours.
  | 'outside_window';

export type BroadcastRoute =
  | { route: 'message' }
  | { route: 'template' }
  | { route: 'skipped'; reason: BroadcastSkipReason };

/** How one customer is reached. */
export const broadcastRoute = (input: {
  platform: string;
  // Their last message was less than 24 hours ago.
  insideWindow: boolean;
  optedOut: boolean;
  hasChat: boolean;
  audience: BroadcastAudience['kind'];
  template: { category: string } | null;
  // Their WhatsApp id.
  externalUserId: string;
}): BroadcastRoute => {
  if (input.optedOut) return { route: 'skipped', reason: 'opted_out' };
  if (!input.hasChat) return { route: 'skipped', reason: 'no_chat' };
  if (input.platform === 'discord' && input.audience !== 'table') {
    return { route: 'skipped', reason: 'discord_needs_list' };
  }
  if (
    (input.platform === 'instagram' || input.platform === 'messenger') &&
    !input.insideWindow
  ) {
    return { route: 'skipped', reason: 'outside_window' };
  }
  if (input.platform !== 'whatsapp' || input.insideWindow) {
    return { route: 'message' };
  }
  if (!input.template) return { route: 'skipped', reason: 'no_template' };
  if (
    input.template.category === 'MARKETING' &&
    isUsWhatsappNumber(input.externalUserId)
  ) {
    return { route: 'skipped', reason: 'us_marketing' };
  }
  return { route: 'template' };
};

/** A template's params for one customer: their name and the message's text. */
export const broadcastTemplateParams = (
  params: string[],
  values: { name: string | null; text: string }
): string[] =>
  params.map(param =>
    param
      .replace(/\{\{\s*name\s*\}\}/g, values.name?.trim() || '')
      .replace(/\{\{\s*text\s*\}\}/g, values.text)
  );
