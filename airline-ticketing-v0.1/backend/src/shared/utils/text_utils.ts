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
