import request from "supertest";
import { describe, expect, it } from "vitest";
import { make_app, signed_up_agent } from "./helpers/app_helper.js";

const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(32, 1)]);
const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(32, 2)]);
const WEBP = Buffer.concat([Buffer.from("RIFF"), Buffer.alloc(4), Buffer.from("WEBP"), Buffer.alloc(16)]);

describe("profile picture", () => {
  it("starts without a picture, then stores, serves and removes one", async () => {
    const ctx = make_app();
    const { agent } = await signed_up_agent(ctx);
    expect((await agent.get("/api/auth/me")).body.data.avatar_version).toBeNull();
    expect((await agent.get("/api/auth/avatar")).status).toBe(404);

    const put = await agent.put("/api/auth/avatar").set("Content-Type", "image/png").send(PNG);
    expect(put.status).toBe(200);
    expect(put.body.data.avatar_version).toEqual(expect.any(String));
    expect(put.body.data).not.toHaveProperty("password_hash");

    const get = await agent.get("/api/auth/avatar").buffer(true).parse((res, done) => {
      const chunks: Buffer[] = [];
      res.on("data", (chunk: Buffer) => chunks.push(chunk));
      res.on("end", () => done(null, Buffer.concat(chunks)));
    });
    expect(get.status).toBe(200);
    expect(get.headers["content-type"]).toBe("image/png");
    expect(get.body.equals(PNG)).toBe(true);

    // a second upload replaces the first
    const replaced = await agent.put("/api/auth/avatar").set("Content-Type", "image/jpeg").send(JPEG);
    expect(replaced.status).toBe(200);
    expect((await agent.put("/api/auth/avatar").set("Content-Type", "image/webp").send(WEBP)).status).toBe(200);
    expect(ctx.db.prepare("SELECT COUNT(*) AS n FROM user_avatar").get()).toEqual({ n: 1 });

    const removed = await agent.delete("/api/auth/avatar");
    expect(removed.status).toBe(200);
    expect(removed.body.data.avatar_version).toBeNull();
    expect((await agent.get("/api/auth/avatar")).status).toBe(404);
  });

  it("refuses wrong types, fake images, empty bodies and big files", async () => {
    const ctx = make_app();
    const { agent } = await signed_up_agent(ctx);
    const svg = await agent.put("/api/auth/avatar").set("Content-Type", "image/svg+xml").send("<svg/>");
    expect(svg.status).toBe(415);
    const fake = await agent.put("/api/auth/avatar").set("Content-Type", "image/png").send(Buffer.from("not an image at all"));
    expect(fake.status).toBe(400);
    const mismatch = await agent.put("/api/auth/avatar").set("Content-Type", "image/jpeg").send(PNG);
    expect(mismatch.status).toBe(400);
    const big = await agent.put("/api/auth/avatar").set("Content-Type", "image/png").send(Buffer.concat([PNG, Buffer.alloc(3 * 1024 * 1024)]));
    expect(big.status).toBe(413);
    expect(big.body.error.message).toMatch(/too large/i);
    expect(ctx.db.prepare("SELECT COUNT(*) AS n FROM user_avatar").get()).toEqual({ n: 0 });
  });

  it("needs a login and keeps pictures per user", async () => {
    const ctx = make_app();
    expect((await request(ctx.app).put("/api/auth/avatar").set("Content-Type", "image/png").send(PNG)).status).toBe(401);
    expect((await request(ctx.app).get("/api/auth/avatar")).status).toBe(401);
    const { agent: first } = await signed_up_agent(ctx);
    const { agent: second } = await signed_up_agent(ctx, { email: "second@example.com" });
    await first.put("/api/auth/avatar").set("Content-Type", "image/png").send(PNG);
    expect((await second.get("/api/auth/avatar")).status).toBe(404);
    expect((await second.get("/api/auth/me")).body.data.avatar_version).toBeNull();
  });
});
