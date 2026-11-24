import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiError, api } from "../src/services/api_service";
import { error_message_from, field_errors_from, required_errors } from "../src/shared/utils/form_utils";
import { MISSING, format_date_time, format_money, format_percent, or_dash } from "../src/shared/utils/format_utils";
import { safe_path } from "../src/routes/require_auth";
import { fail, mock_api, ok } from "./helpers/mock_api";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("format utils", () => {
  it("shows a dash for missing values, never undefined or null", () => {
    expect(or_dash(undefined)).toBe(MISSING);
    expect(or_dash(null)).toBe(MISSING);
    expect(or_dash("")).toBe(MISSING);
    expect(or_dash(0)).toBe("0");
    expect(format_money(null)).toBe(MISSING);
    expect(format_percent(undefined)).toBe(MISSING);
    expect(format_date_time("not a date")).toBe(MISSING);
  });

  it("formats money from cents, percent and local times", () => {
    expect(format_money(12550)).toContain("125.50");
    expect(format_money(0)).toContain("0.00");
    expect(format_percent(75)).toBe("75%");
    expect(format_date_time("2027-03-01T01:00:00.000Z", "Asia/Manila")).toContain("09:00");
    expect(format_date_time("2027-03-01T01:00:00.000Z", "UTC")).toContain("01:00");
  });
});

describe("api service", () => {
  it("returns the data of a successful call and sends json with cookies", async () => {
    const { fetch_mock } = mock_api({ "POST /auth/login": () => ok({ id: 1 }) });
    const result = await api.post<{ id: number }>("/auth/login", { email: "a@b.c" });
    expect(result).toEqual({ id: 1 });
    const init = fetch_mock.mock.calls[0]![1] as RequestInit;
    expect(init.credentials).toBe("include");
    expect(init.body).toBe(JSON.stringify({ email: "a@b.c" }));
  });

  it("turns the shared error shape into an ApiError with field details", async () => {
    mock_api({
      "POST /auth/signup": () =>
        fail(400, "validation_failed", "some fields are missing or invalid", [{ field: "email", message: "must be a valid email address" }]),
    });
    const error = await api.post("/auth/signup", {}).catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(ApiError);
    const api_error = error as ApiError;
    expect(api_error.status).toBe(400);
    expect(api_error.code).toBe("validation_failed");
    expect(field_errors_from(api_error)).toEqual({ email: "must be a valid email address" });
    expect(api_error.is_temporary).toBe(false);
  });

  it("never shows the text of a server fault", async () => {
    mock_api({ "GET /boom": () => fail(500, "internal_error", "SqliteError: no such table at /srv/app.js:12") });
    const error = (await api.get("/boom").catch((caught: unknown) => caught)) as ApiError;
    expect(error.message).not.toContain("Sqlite");
    expect(error.is_temporary).toBe(true);
  });

  it("reports an unreachable server as a temporary error", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("failed to fetch")));
    const error = (await api.get("/anything").catch((caught: unknown) => caught)) as ApiError;
    expect(error.status).toBe(0);
    expect(error.code).toBe("network_error");
    expect(error.is_temporary).toBe(true);
  });

  it("handles a reply that is not json", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("<html>bad gateway</html>", { status: 502 })));
    const error = (await api.get("/anything").catch((caught: unknown) => caught)) as ApiError;
    expect(error.status).toBe(502);
    expect(error.message).not.toContain("html");
  });
});

describe("form utils", () => {
  it("lists empty required fields", () => {
    expect(required_errors({ a: " ", b: "x" }, { a: "Name", b: "Email" })).toEqual({ a: "Name Is Required" });
  });

  it("gives a safe message for unknown errors", () => {
    expect(error_message_from(new Error("stack trace here"))).toBe("Something Went Wrong. Please Try Again.");
  });
});

describe("safe_path", () => {
  it("only allows paths inside the app", () => {
    expect(safe_path("/profile")).toBe("/profile");
    expect(safe_path("//evil.example")).toBe("/");
    expect(safe_path("https://evil.example")).toBe("/");
    expect(safe_path(undefined)).toBe("/");
  });
});
