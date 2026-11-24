import { ApiError } from "../../services/api_service";

export type FieldErrors = Record<string, string>;

/** field errors from a failed call. the first message per field wins. */
export function field_errors_from(error: unknown): FieldErrors {
  const errors: FieldErrors = {};
  if (error instanceof ApiError) {
    for (const detail of error.details) {
      if (!(detail.field in errors)) errors[detail.field] = detail.message;
    }
  }
  return errors;
}

/** a short message for a banner or toast. never shows raw errors. */
export function error_message_from(error: unknown): string {
  if (error instanceof ApiError) return error.message;
  return "Something Went Wrong. Please Try Again.";
}

/**
 * quick check for empty required fields, so people get an inline message without a
 * round trip. this is for usability only. the backend validates everything again.
 */
export function required_errors(values: Record<string, string>, labels: Record<string, string>): FieldErrors {
  const errors: FieldErrors = {};
  for (const [field, label] of Object.entries(labels)) {
    if ((values[field] ?? "").trim() === "") errors[field] = `${label} Is Required`;
  }
  return errors;
}
