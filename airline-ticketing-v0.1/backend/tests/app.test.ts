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

  it("denies unknown api routes to anyone who is not logged in", async () => {
    const res = await request(app).get("/api/nope");
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe("unauthenticated");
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

describe("origin rule", () => {
  it("allows the configured origin and the same host the request was sent to", async () => {
    const configured = await request(app).post("/api/health").set("Origin", "http://localhost:6002").send({});
    expect(configured.status).not.toBe(403);
    const same_host = await request(app).post("/api/health").set("Host", "10.0.0.5:6002").set("Origin", "http://10.0.0.5:6002").send({});
    expect(same_host.status).not.toBe(403);
    const other_host = await request(app).post("/api/health").set("Host", "10.0.0.5:6002").set("Origin", "http://evil.example:6002").send({});
    expect(other_host.status).toBe(403);
    const not_a_url = await request(app).post("/api/health").set("Origin", "nonsense").send({});
    expect(not_a_url.status).toBe(403);
  });
});
