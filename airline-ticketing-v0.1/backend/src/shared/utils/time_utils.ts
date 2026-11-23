// all stored times are iso 8601 utc strings. admins type local times in the airport's
// time zone, and these helpers turn them into utc before anything is stored.

export function is_valid_time_zone(time_zone: string): boolean {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: time_zone });
    return true;
  } catch {
    return false;
  }
}

const LOCAL_PATTERN = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2}))?$/;

/** how far the zone is ahead of utc at a given instant, in milliseconds. */
function zone_offset_ms(utc_ms: number, time_zone: string): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: time_zone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(new Date(utc_ms));
  const read = (type: string) => Number(parts.find((part) => part.type === type)?.value);
  const as_if_utc = Date.UTC(read("year"), read("month") - 1, read("day"), read("hour"), read("minute"), read("second"));
  return as_if_utc - Math.floor(utc_ms / 1000) * 1000;
}

/**
 * "2027-03-01T09:00" typed in Asia/Manila becomes the utc instant 2027-03-01T01:00:00.000Z.
 * returns null when the text is not a real date and time.
 */
export function local_to_utc(local: string, time_zone: string): Date | null {
  const match = LOCAL_PATTERN.exec(local.trim());
  if (!match) return null;
  const [year, month, day, hour, minute, second] = [1, 2, 3, 4, 5, 6].map((i) => Number(match[i] ?? 0)) as [number, number, number, number, number, number];
  const naive = Date.UTC(year, month - 1, day, hour, minute, second);
  const check = new Date(naive);
  // reject 2027-02-30 and similar, which Date would silently roll forward
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day ||
    check.getUTCHours() !== hour ||
    check.getUTCMinutes() !== minute
  ) {
    return null;
  }
  // two passes, so a date near a daylight saving change still lands on the right instant
  let guess = naive - zone_offset_ms(naive, time_zone);
  guess = naive - zone_offset_ms(guess, time_zone);
  return new Date(guess);
}

export function minutes_between(from: Date, to: Date): number {
  return Math.round((to.getTime() - from.getTime()) / 60_000);
}

/** the reverse of local_to_utc: an iso utc string shown as "YYYY-MM-DDTHH:mm" in a time zone. */
export function utc_to_local(iso: string, time_zone: string): string {
  const shifted = new Date(new Date(iso).getTime() + zone_offset_ms(new Date(iso).getTime(), time_zone));
  return shifted.toISOString().slice(0, 16);
}
