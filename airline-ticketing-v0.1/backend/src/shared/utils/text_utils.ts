import { z } from "zod";

// control characters, plus angle brackets so stored text can never carry markup
// into print views or csv files.
// eslint-disable-next-line no-control-regex
const UNSAFE_CHARS = /[\u0000-\u001f\u007f<>]/g;

export function clean_string(value: string): string {
  return value.replace(UNSAFE_CHARS, "").trim();
}

/** a required text field: unsafe characters removed, trimmed, 1 to `max` characters. */
export const clean_text = (max: number) =>
  z.string().transform(clean_string).pipe(z.string().min(1, "is required").max(max, `must be at most ${max} characters`));

/** an optional text field: empty or missing becomes undefined. */
export const clean_optional_text = (max: number) =>
  z
    .string()
    .transform(clean_string)
    .pipe(z.string().max(max, `must be at most ${max} characters`))
    .transform((value) => (value === "" ? undefined : value))
    .optional();

export const email_field = z
  .string()
  .transform((value) => clean_string(value).toLowerCase())
  .pipe(z.string().max(254).email("must be a valid email address"));

export const phone_field = z
  .string()
  .transform(clean_string)
  .pipe(z.string().regex(/^\+?[0-9][0-9 ()-]{5,23}$/, "must be a valid phone number"));

const MINOR_WORDS = new Set(["a", "an", "and", "as", "at", "but", "by", "for", "in", "of", "on", "or", "the", "to", "up", "via", "vs", "per"]);
const ACRONYMS: Record<string, string> = { pnr: "PNR", csv: "CSV", id: "ID", qr: "QR", vat: "VAT", utc: "UTC", cvv: "CVV", ok: "OK", url: "URL", api: "API", json: "JSON" };
// words that join a verb, as in "check in" and "log in", and stay capitalised
const PARTICLE_WORDS = new Set(["in", "up", "out", "on", "off"]);
const PARTICLE_VERBS = new Set(["check", "checked", "log", "logged", "sign", "signed", "fill", "filled"]);

function title_word(word: string, force_capital: boolean): string {
  const match = /^([^A-Za-z0-9]*)(.*?)([^A-Za-z0-9]*)$/.exec(word);
  const [, before = "", core = "", after = ""] = match ?? [];
  if (core === "") return word;
  if (/\d/.test(core) || /[A-Z]/.test(core.slice(1)) || core.includes("@") || core.includes("_")) return word;
  if (core.includes("/") || core.includes("-")) {
    return before + core.split(/([/-])/).map((part) => (part === "/" || part === "-" ? part : title_word(part, true))).join("") + after;
  }
  const lower = core.toLowerCase();
  const acronym = ACRONYMS[lower];
  if (acronym) return before + acronym + after;
  if (!force_capital && MINOR_WORDS.has(lower)) return before + lower + after;
  return before + core.charAt(0).toUpperCase() + core.slice(1) + after;
}

/**
 * title case for a short text, such as an error message from a validation library.
 * small words (a, of, to ...) stay lowercase unless they start or end the text, or follow
 * a verb like "check" in "check in". words with digits, capitals or symbols are kept as they are.
 */
export function title_case(text: string): string {
  const parts = text.replace(/_/g, " ").split(/(\s+)/);
  const word_indexes = parts.map((part, index) => (part.trim() === "" ? -1 : index)).filter((index) => index >= 0);
  const last = word_indexes[word_indexes.length - 1];
  let previous = "";
  return parts
    .map((part, index) => {
      if (part.trim() === "") return part;
      const first = index === word_indexes[0];
      const after_verb = PARTICLE_WORDS.has(part.toLowerCase()) && PARTICLE_VERBS.has(previous.toLowerCase());
      previous = part.replace(/[^A-Za-z]/g, "");
      return title_word(part, first || index === last || after_verb);
    })
    .join("");
}
