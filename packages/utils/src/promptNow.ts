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
