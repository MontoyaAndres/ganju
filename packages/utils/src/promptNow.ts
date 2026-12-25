const isTimeZone = (zone: string): boolean => {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: zone });
    return true;
  } catch {
    return false;
  }
};

// The first of the given zones that is a real IANA name.
export const firstTimeZone = (
  ...zones: (string | null | undefined)[]
): string | null => {
  for (const zone of zones) {
    if (typeof zone === 'string' && zone.trim() && isTimeZone(zone.trim())) {
      return zone.trim();
    }
  }
  return null;
};

const offsetLabel = (now: Date, timeZone: string): string => {
  const name =
    new Intl.DateTimeFormat('en-US', {
      timeZone,
      timeZoneName: 'longOffset'
    })
      .formatToParts(now)
      .find(part => part.type === 'timeZoneName')?.value ?? 'GMT';
  // "GMT-05:00", or "GMT" alone at zero.
  return name === 'GMT' ? 'UTC+00:00' : name.replace('GMT', 'UTC');
};

/**
 * "Now" for a bot's system prompt, as the wall clock where the business is.
 * Given only a UTC timestamp, models read its hour as local and told customers
 * it was 9 pm at 4 pm.
 */
export const formatPromptNow = (now: Date, timeZone: string | null): string => {
  const zone = timeZone ?? 'UTC';
  const local = new Intl.DateTimeFormat('en-US', {
    timeZone: zone,
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23'
  }).format(now);
  if (!timeZone) {
    return `Current date and time: ${local} UTC. Resolve relative dates and times in UTC unless the user specifies a zone.`;
  }
  return `Current date and time: ${local} in ${timeZone} (${offsetLabel(now, timeZone)}). This is the user's time zone: resolve relative dates and times ("today", "tomorrow", "9am") in it, and give times in it.`;
};

const HISTORY_GAP_MS = 6 * 60 * 60 * 1000;

/**
 * When each stretch of an earlier chat was sent, for the messages that start
 * one (null for the rest): a new stretch begins on another day, or after hours
 * of silence. All null when the whole chat is recent. Without it, models read
 * Wednesday's "we open tomorrow" on Friday as a mistake and apologized for it.
 */
export const historySentLabels = (
  sentAt: Date[],
  now: Date,
  timeZone: string | null
): (string | null)[] => {
  const zone = timeZone ?? 'UTC';
  const day = new Intl.DateTimeFormat('en-CA', { timeZone: zone });
  const label = (withYear: boolean) =>
    new Intl.DateTimeFormat('en-US', {
      timeZone: zone,
      weekday: 'long',
      ...(withYear ? { year: 'numeric' as const } : {}),
      month: 'long',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23'
    });
  const year = (date: Date) => day.format(date).slice(0, 4);
  const apart = (before: Date, after: Date) =>
    after.getTime() - before.getTime() >= HISTORY_GAP_MS ||
    day.format(before) !== day.format(after);
  const starts = sentAt.map((at, i) => i === 0 || apart(sentAt[i - 1], at));
  const last = sentAt[sentAt.length - 1];
  if (!last || (!starts.includes(true, 1) && !apart(last, now))) {
    return sentAt.map(() => null);
  }
  // The year only when it isn't this one: last December reads like this
  // week otherwise.
  return sentAt.map((at, i) =>
    starts[i] ? label(year(at) !== year(now)).format(at) : null
  );
};

export const historySentMark = (label: string): string => `(Sent ${label}:) `;

// A model that copies the mark from its own earlier replies would show it to
// the customer, and the next turn would date it twice.
export const withoutSentMark = (text: string): string =>
  text.replace(/^(\s*\(Sent [^()\n]{1,80}:\)\s*)+/, '');

export const HISTORY_DATES_NOTE =
  'Earlier messages in this chat were sent on the dates marked "(Sent …:)". What they say about today, tomorrow, the time or being open was about that moment and may have been right then: do not correct it or apologize for it, answer for now, and check again anything that changes with time. Never write such marks in your replies.';
