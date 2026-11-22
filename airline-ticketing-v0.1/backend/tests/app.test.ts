import request from "supertest";
import { describe, expect, it } from "vitest";
import { create_app } from "../src/app.js";
import { load_environment } from "../src/config/environment.js";

const app = create_app({ db: undefined as never, env: load_environment({}) });

describe("app skeleton", () => {
  it("answers the health check", async () => {
    const res = await request(app).get("/api/health");
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ data: { status: "ok" } });
  });

  it("uses the shared error shape for unknown routes", async () => {
    const res = await request(app).get("/api/nope");
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe("not_found");
    expect(typeof res.body.error.message).toBe("string");
  });

  it("rejects a state changing request from another origin", async () => {
    const res = await request(app)
      .post("/api/health")
      .set("Origin", "http://evil.example")
      .send({});
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe("forbidden");
  });

  it("rejects malformed json with the shared error shape", async () => {
    const res = await request(app)
      .post("/api/health")
      .set("Content-Type", "application/json")
      .send("{bad");
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("validation_failed");
  });
});
