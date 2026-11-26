import request from "supertest";
import { describe, expect, it } from "vitest";
import { is_origin_allowed } from "../src/core/middleware/origin_middleware.js";
import { make_app } from "./helpers/app_helper.js";

describe("cors and origin rules", () => {
  it("answers a preflight from a device on the local network", async () => {
    const { app } = make_app();
    const res = await request(app)
      .options("/api/auth/login")
      .set("Origin", "http://192.168.1.20:6002")
      .set("Host", "192.168.1.10:4002")
      .set("Access-Control-Request-Method", "POST")
      .set("Access-Control-Request-Headers", "content-type");
    expect(res.status).toBe(204);
    expect(res.headers["access-control-allow-origin"]).toBe("http://192.168.1.20:6002");
    expect(res.headers["access-control-allow-credentials"]).toBe("true");
  });

  it("adds the headers to normal responses and sends nothing to unknown origins", async () => {
    const { app } = make_app();
    const ok = await request(app).get("/api/health").set("Origin", "http://localhost:6002");
    expect(ok.headers["access-control-allow-origin"]).toBe("http://localhost:6002");
    const other = await request(app).get("/api/health").set("Origin", "https://evil.example.com");
    expect(other.headers["access-control-allow-origin"]).toBeUndefined();
  });

  it("applies the rules", () => {
    const list = "http://localhost:6002";
    expect(is_origin_allowed("http://localhost:6002", list, "x:4002", true)).toBe(true);
    expect(is_origin_allowed("http://phone.example.com:6002", list, "phone.example.com:4002", true)).toBe(true);
    expect(is_origin_allowed("http://192.168.1.5:6002", list, "api.example.com", true)).toBe(false);
    expect(is_origin_allowed("http://192.168.1.5:6002", list, "api.example.com", false)).toBe(true);
    expect(is_origin_allowed("https://evil.example.com", list, "api.example.com", false)).toBe(false);
    expect(is_origin_allowed("https://any.example.com", "*", "api.example.com", true)).toBe(true);
    expect(is_origin_allowed("not a url", list, "x", false)).toBe(false);
  });
});
