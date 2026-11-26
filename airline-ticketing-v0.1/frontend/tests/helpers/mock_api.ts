import { vi } from "vitest";

export interface MockReply {
  status?: number;
  body: unknown;
}

type Handler = (body: Record<string, unknown> | undefined) => MockReply | Promise<MockReply>;

export interface RecordedCall {
  method: string;
  path: string;
  body: Record<string, unknown> | undefined;
}

export const ok = (data: unknown, status = 200): MockReply => ({ status, body: { data } });
export const fail = (status: number, code: string, message: string, details?: unknown): MockReply => ({
  status,
  body: { error: { code, message, details } },
});

export const ANA = {
  id: 1,
  first_name: "Ana",
  last_name: "Cruz",
  email: "ana@example.com",
  phone: "+63 917 123 4567",
  address: "12 Rizal St, Manila",
  role: "user",
  created_at: "2026-11-22T13:37:54.864Z",
};

/** replace fetch with handlers keyed by "METHOD /path" (without the /api prefix). */
export function mock_api(handlers: Record<string, Handler>) {
  const calls: RecordedCall[] = [];
  const fetch_mock = vi.fn(async (url: string, init?: RequestInit) => {
    const path = String(url).replace(/^\/api/, "");
    const method = init?.method ?? "GET";
    // a file upload has no json, so the test sees its type instead
    const body = typeof init?.body === "string" ? (JSON.parse(init.body) as Record<string, unknown>) : init?.body ? { file_type: (init.body as Blob).type } : undefined;
    calls.push({ method, path, body });
    const handler = handlers[`${method} ${path}`];
    const reply = handler ? await handler(body) : fail(404, "not_found", "route not found");
    return new Response(JSON.stringify(reply.body), {
      status: reply.status ?? 200,
      headers: { "Content-Type": "application/json" },
    });
  });
  vi.stubGlobal("fetch", fetch_mock);
  return { calls, fetch_mock };
}
