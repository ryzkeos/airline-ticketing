import { API_BASE } from "../config/api_config";
import type { FieldError } from "../types/api_types";

/** every failed call becomes one of these, whatever went wrong. */
export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details: FieldError[];
  /** the details exactly as sent, for errors that carry data instead of field messages, like a declined payment. */
  readonly raw_details: unknown;

  constructor(status: number, code: string, message: string, details: FieldError[] = [], raw_details: unknown = undefined) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.details = details;
    this.raw_details = raw_details;
  }

  /** the server could not be reached, or answered with a server fault. worth a retry button. */
  get is_temporary(): boolean {
    return this.status === 0 || this.status >= 500;
  }
}

function read_field_errors(details: unknown): FieldError[] {
  if (!Array.isArray(details)) return [];
  return details.filter(
    (item): item is FieldError =>
      typeof item === "object" &&
      item !== null &&
      typeof (item as FieldError).field === "string" &&
      typeof (item as FieldError).message === "string",
  );
}

async function send(method: string, path: string, body?: unknown, file?: Blob): Promise<{ data?: unknown; meta?: unknown }> {
  let response: Response;
  try {
    response = await fetch(`${API_BASE}${path}`, {
      method,
      credentials: "include",
      headers: file ? { "Content-Type": file.type } : body !== undefined ? { "Content-Type": "application/json" } : undefined,
      body: file ?? (body !== undefined ? JSON.stringify(body) : undefined),
    });
  } catch {
    throw new ApiError(0, "network_error", "Cannot Reach the Server. Check Your Connection and Try Again.");
  }

  let payload: unknown = null;
  try {
    payload = await response.json();
  } catch {
    // an empty or non json body is handled below
  }
  const record = (typeof payload === "object" && payload !== null ? payload : {}) as {
    data?: unknown;
    error?: { code?: unknown; message?: unknown; details?: unknown };
  };

  if (!response.ok) {
    const code = typeof record.error?.code === "string" ? record.error.code : "internal_error";
    // the backend only sends safe messages, but a server fault never shows its own text
    const message =
      response.status >= 500 || typeof record.error?.message !== "string"
        ? "Something Went Wrong on Our Side. Please Try Again."
        : record.error.message;
    throw new ApiError(response.status, code, message, read_field_errors(record.error?.details), record.error?.details);
  }
  return record;
}

export async function api_request<T>(method: string, path: string, body?: unknown, file?: Blob): Promise<T> {
  return (await send(method, path, body, file)).data as T;
}

export interface PageMeta {
  page: number;
  page_size: number;
  total: number;
}

/** for list endpoints, which answer with { data, meta }. */
export async function api_page<T>(path: string): Promise<{ data: T[]; meta: PageMeta }> {
  const record = await send("GET", path);
  return { data: record.data as T[], meta: record.meta as PageMeta };
}

export const api = {
  get: <T>(path: string) => api_request<T>("GET", path),
  post: <T>(path: string, body?: unknown) => api_request<T>("POST", path, body ?? {}),
  patch: <T>(path: string, body: unknown) => api_request<T>("PATCH", path, body),
  delete: <T>(path: string) => api_request<T>("DELETE", path),
  /** sends the file itself as the body, with its own content type */
  upload: <T>(path: string, file: Blob) => api_request<T>("PUT", path, undefined, file),
};
