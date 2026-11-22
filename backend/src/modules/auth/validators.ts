import { z } from "zod";
import { clean_text, email_field, phone_field } from "../../shared/utils/text_utils.js";

// bcrypt only reads the first 72 bytes, so longer passwords are refused instead of silently cut.
export const password_field = z
  .string()
  .min(8, "must be at least 8 characters")
  .refine((value) => new TextEncoder().encode(value).length <= 72, "must be at most 72 bytes")
  .refine((value) => /[A-Za-z]/.test(value) && /[0-9]/.test(value), "must contain a letter and a number");

export const signup_schema = z.object({
  first_name: clean_text(60),
  last_name: clean_text(60),
  email: email_field,
  phone: phone_field,
  address: clean_text(200),
  password: password_field,
});

export const login_schema = z.object({
  email: email_field,
  // not checked against the password rules, so old or odd passwords can still be tried
  password: z.string().min(1).max(200),
});

export const profile_schema = z
  .object({
    first_name: clean_text(60),
    last_name: clean_text(60),
    phone: phone_field,
    address: clean_text(200),
  })
  .partial()
  .refine((value) => Object.keys(value).length > 0, "send at least one field to change");

export const change_password_schema = z.object({
  current_password: z.string().min(1).max(200),
  new_password: password_field,
});

export const user_id_param_schema = z.object({
  id: z.coerce.number().int().positive(),
});

// password reset draft. not secure, see password_reset_routes.ts
export const reset_request_schema = z.object({ email: email_field });
export const reset_confirm_schema = z.object({
  token: z.string().min(1).max(200),
  new_password: password_field,
});
