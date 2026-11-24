// one place for how values are shown. missing values show a dash, never "undefined" or "null".

export const MISSING = "—";

export function or_dash(value: string | number | null | undefined): string {
  if (value === null || value === undefined || value === "") return MISSING;
  return String(value);
}

/** money is stored as integer cents. 12550 becomes "PHP 125.50". */
export function format_money(cents: number | null | undefined, currency = "PHP"): string {
  if (cents === null || cents === undefined || !Number.isFinite(cents)) return MISSING;
  return new Intl.NumberFormat("en-PH", { style: "currency", currency }).format(cents / 100);
}

export function format_percent(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return MISSING;
  return `${new Intl.NumberFormat("en-PH", { maximumFractionDigits: 1 }).format(value)}%`;
}

/** an iso utc timestamp shown in a given iana time zone, for example the airport's. */
export function format_date_time(iso: string | null | undefined, time_zone?: string): string {
  if (!iso) return MISSING;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return MISSING;
  return new Intl.DateTimeFormat("en-GB", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: time_zone,
  }).format(date);
}

export function format_date(iso: string | null | undefined, time_zone?: string): string {
  if (!iso) return MISSING;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return MISSING;
  return new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeZone: time_zone }).format(date);
}

export function full_name(person: { first_name: string; last_name: string }): string {
  return `${person.first_name} ${person.last_name}`.trim();
}

/** 95 becomes "1h 35m". */
export function format_duration(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return hours > 0 ? `${hours}h ${rest}m` : `${rest}m`;
}

/** the clock time only, in a time zone. */
export function format_time(iso: string, time_zone?: string): string {
  return new Intl.DateTimeFormat("en-GB", { timeStyle: "short", timeZone: time_zone }).format(new Date(iso));
}

/** "checked_in" becomes "Checked In". used for status and type words that come from the backend. */
export function title_case(text: string): string {
  return text
    .replace(/_/g, " ")
    .split(" ")
    .map((word) => (word ? word[0]!.toUpperCase() + word.slice(1) : word))
    .join(" ");
}
