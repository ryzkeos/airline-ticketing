import request from "supertest";
import { describe, expect, it } from "vitest";
import { seed_admin } from "../src/modules/auth/seed_admin.js";
import { make_app, set_role, SIGNUP, signed_up_agent } from "./helpers/app_helper.js";

function cookie_of(res: request.Response): string {
  const header = res.headers["set-cookie"] as unknown as string[] | undefined;
  return (header ?? [])[0] ?? "";
}

describe("signup", () => {
  it("creates a normal user, logs them in and never returns the password hash", async () => {
    const ctx = make_app();
    const res = await request(ctx.app).post("/api/auth/signup").send(SIGNUP);
    expect(res.status).toBe(201);
    expect(res.body.data).toMatchObject({ email: "ana@example.com", role: "user", first_name: "Ana" });
    expect(JSON.stringify(res.body)).not.toContain("password");

    const cookie = cookie_of(res);
    expect(cookie).toContain("airline_session=");
    expect(cookie).toContain("HttpOnly");
    expect(cookie).toContain("SameSite=Lax");

    const stored = ctx.db.prepare("SELECT password_hash FROM user").get() as { password_hash: string };
    expect(stored.password_hash).toMatch(/^\$2[aby]\$/);
    expect(stored.password_hash).not.toContain(SIGNUP.password);
  });

  it("stores only a hash of the session token", async () => {
    const ctx = make_app();
    const res = await request(ctx.app).post("/api/auth/signup").send(SIGNUP);
    const token = /airline_session=([^;]+)/.exec(cookie_of(res))![1]!;
    const row = ctx.db.prepare("SELECT id FROM session").get() as { id: string };
    expect(row.id).not.toBe(token);
    expect(row.id).toHaveLength(64);
  });

  it("ignores a role sent by the client", async () => {
    const ctx = make_app();
    const res = await request(ctx.app).post("/api/auth/signup").send({ ...SIGNUP, role: "admin" });
    expect(res.status).toBe(201);
    expect(res.body.data.role).toBe("user");
  });

  it("rejects missing and invalid fields with field details", async () => {
    const ctx = make_app();
    const res = await request(ctx.app)
      .post("/api/auth/signup")
      .send({ first_name: "", email: "nope", password: "short" });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("validation_failed");
    const fields = (res.body.error.details as Array<{ field: string }>).map((d) => d.field);
    expect(fields).toEqual(expect.arrayContaining(["first_name", "last_name", "email", "phone", "address", "password"]));
  });

  it("requires a password with a letter and a number", async () => {
    const ctx = make_app();
    const res = await request(ctx.app).post("/api/auth/signup").send({ ...SIGNUP, password: "onlyletters" });
    expect(res.status).toBe(400);
  });

  it("removes markup characters from text fields", async () => {
    const ctx = make_app();
    const res = await request(ctx.app)
      .post("/api/auth/signup")
      .send({ ...SIGNUP, first_name: "  <b>Ana</b>  ", address: "12 Rizal\u0000 St" });
    expect(res.status).toBe(201);
    expect(res.body.data.first_name).toBe("bAna/b");
    expect(res.body.data.address).toBe("12 Rizal St");
  });

  it("refuses a second account with the same email, in any letter case", async () => {
    const ctx = make_app();
    await request(ctx.app).post("/api/auth/signup").send(SIGNUP);
    const res = await request(ctx.app).post("/api/auth/signup").send({ ...SIGNUP, email: "ANA@Example.com" });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe("conflict");
  });

  it("refuses a request from another origin", async () => {
    const ctx = make_app();
    const res = await request(ctx.app)
      .post("/api/auth/signup")
      .set("Origin", "http://evil.example")
      .send(SIGNUP);
    expect(res.status).toBe(403);
  });
});

describe("login and logout", () => {
  it("logs in with the right password and gives a new session", async () => {
    const ctx = make_app();
    await request(ctx.app).post("/api/auth/signup").send(SIGNUP);
    const res = await request(ctx.app)
      .post("/api/auth/login")
      .send({ email: "ANA@example.com", password: SIGNUP.password });
    expect(res.status).toBe(200);
    expect(res.body.data.email).toBe("ana@example.com");
    expect(cookie_of(res)).toContain("airline_session=");
  });

  it("gives the same answer for a wrong password and an unknown email", async () => {
    const ctx = make_app();
    await request(ctx.app).post("/api/auth/signup").send(SIGNUP);
    const wrong = await request(ctx.app).post("/api/auth/login").send({ email: SIGNUP.email, password: "wrong-pass-1" });
    const unknown = await request(ctx.app).post("/api/auth/login").send({ email: "who@example.com", password: "wrong-pass-1" });
    expect(wrong.status).toBe(401);
    expect(unknown.status).toBe(401);
    expect(wrong.body).toEqual(unknown.body);
  });

  it("logs out and the old cookie stops working", async () => {
    const ctx = make_app();
    const { agent } = await signed_up_agent(ctx);
    expect((await agent.get("/api/auth/me")).status).toBe(200);
    expect((await agent.post("/api/auth/logout")).status).toBe(200);
    expect((await agent.get("/api/auth/me")).status).toBe(401);
  });

  it("rejects an expired session", async () => {
    const ctx = make_app();
    const { agent } = await signed_up_agent(ctx);
    ctx.db.prepare("UPDATE session SET expires_at = '2000-01-01T00:00:00.000Z'").run();
    const res = await agent.get("/api/auth/me");
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe("unauthenticated");
  });

  it("answers 401 for /me without a cookie", async () => {
    const ctx = make_app();
    expect((await request(ctx.app).get("/api/auth/me")).status).toBe(401);
  });
});

describe("profile", () => {
  it("updates allowed fields and ignores email and role", async () => {
    const ctx = make_app();
    const { agent } = await signed_up_agent(ctx);
    const res = await agent
      .patch("/api/auth/profile")
      .send({ phone: "09171112222", address: "New Address 5", email: "other@example.com", role: "admin" });
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({
      phone: "09171112222",
      address: "New Address 5",
      email: "ana@example.com",
      role: "user",
    });
  });

  it("rejects an empty change and an invalid phone", async () => {
    const ctx = make_app();
    const { agent } = await signed_up_agent(ctx);
    expect((await agent.patch("/api/auth/profile").send({})).status).toBe(400);
    expect((await agent.patch("/api/auth/profile").send({ phone: "abc" })).status).toBe(400);
  });

  it("changes the password, logs out other devices, and the new password works", async () => {
    const ctx = make_app();
    const { agent } = await signed_up_agent(ctx);
    const other_device = request.agent(ctx.app);
    await other_device.post("/api/auth/login").send({ email: SIGNUP.email, password: SIGNUP.password });

    const bad = await agent.post("/api/auth/change_password").send({ current_password: "nope", new_password: "newpass456" });
    expect(bad.status).toBe(400);

    const ok = await agent.post("/api/auth/change_password").send({ current_password: SIGNUP.password, new_password: "newpass456" });
    expect(ok.status).toBe(200);
    expect((await agent.get("/api/auth/me")).status).toBe(200);
    expect((await other_device.get("/api/auth/me")).status).toBe(401);

    const login = await request(ctx.app).post("/api/auth/login").send({ email: SIGNUP.email, password: "newpass456" });
    expect(login.status).toBe(200);
  });
});

describe("roles", () => {
  it("denies api routes without a session, and the admin area to normal users", async () => {
    const ctx = make_app();
    expect((await request(ctx.app).get("/api/anything")).status).toBe(401);
    expect((await request(ctx.app).post("/api/admin/users/1/promote")).status).toBe(401);

    const { agent } = await signed_up_agent(ctx);
    const denied = await agent.post("/api/admin/users/1/promote");
    expect(denied.status).toBe(403);
    expect(denied.body.error.code).toBe("forbidden");
    expect((await agent.get("/api/anything")).status).toBe(404); // logged in, route unknown
  });

  it("lets an admin promote a user and writes the audit log", async () => {
    const ctx = make_app();
    const { agent: admin_agent, user: admin } = await signed_up_agent(ctx, { email: "boss@example.com" });
    set_role(ctx.db, admin.id, "admin");
    const { user: target } = await signed_up_agent(ctx, { email: "target@example.com" });

    const res = await admin_agent.post(`/api/admin/users/${target.id}/promote`);
    expect(res.status).toBe(200);
    expect(res.body.data.role).toBe("admin");

    const log = ctx.db.prepare("SELECT * FROM audit_log").all() as Array<Record<string, unknown>>;
    expect(log).toHaveLength(1);
    expect(log[0]).toMatchObject({ actor_id: admin.id, action: "user.promote", target_type: "user", target_id: target.id });
    expect(JSON.parse(log[0]!.details as string)).toMatchObject({ to: "admin" });
  });

  it("answers 409 for an admin, 404 for an unknown user and 400 for a bad id", async () => {
    const ctx = make_app();
    const { agent, user } = await signed_up_agent(ctx);
    set_role(ctx.db, user.id, "admin");
    expect((await agent.post(`/api/admin/users/${user.id}/promote`)).status).toBe(409);
    expect((await agent.post("/api/admin/users/999/promote")).status).toBe(404);
    expect((await agent.post("/api/admin/users/abc/promote")).status).toBe(400);
    expect(ctx.db.prepare("SELECT COUNT(*) AS n FROM audit_log").get()).toEqual({ n: 0 });
  });

  it("applies a role change on the very next request", async () => {
    const ctx = make_app();
    const { agent, user } = await signed_up_agent(ctx);
    expect((await agent.post("/api/admin/users/1/promote")).status).toBe(403);
    set_role(ctx.db, user.id, "admin");
    expect((await agent.post("/api/admin/users/999/promote")).status).toBe(404); // got past the role check
    set_role(ctx.db, user.id, "user");
    expect((await agent.post("/api/admin/users/999/promote")).status).toBe(403);
  });
});

describe("seed admin", () => {
  it("creates the first admin once and records it", async () => {
    const ctx = make_app({ SEED_ADMIN_EMAIL: "root@example.com", SEED_ADMIN_PASSWORD: "rootpass123" });
    expect(await seed_admin(ctx.db, ctx.env)).toBe("created");
    expect(await seed_admin(ctx.db, ctx.env)).toBe("exists");
    expect(ctx.db.prepare("SELECT COUNT(*) AS n FROM user").get()).toEqual({ n: 1 });
    expect(ctx.db.prepare("SELECT action FROM audit_log").all()).toEqual([{ action: "seed.admin_created" }]);

    const agent = request.agent(ctx.app);
    const login = await agent.post("/api/auth/login").send({ email: "root@example.com", password: "rootpass123" });
    expect(login.body.data.role).toBe("admin");
    expect((await agent.post("/api/admin/users/999/promote")).status).toBe(404);
  });
});

describe("password reset draft", () => {
  it("is switched off by default", async () => {
    const ctx = make_app();
    expect((await request(ctx.app).get("/api/auth/features")).body.data).toEqual({ password_reset: false });
    const res = await request(ctx.app).post("/api/auth/password_reset/request").send({ email: SIGNUP.email });
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe("feature_disabled");
    const confirm = await request(ctx.app).post("/api/auth/password_reset/confirm").send({ token: "x", new_password: "newpass456" });
    expect(confirm.body.error.code).toBe("feature_disabled");
  });

  it("works as a stub when the flag is on, with a warning, and a token is used once", async () => {
    const ctx = make_app({ FEATURE_PASSWORD_RESET: "true" });
    await request(ctx.app).post("/api/auth/signup").send(SIGNUP);
    expect((await request(ctx.app).get("/api/auth/features")).body.data.password_reset).toBe(true);

    const req_res = await request(ctx.app).post("/api/auth/password_reset/request").send({ email: SIGNUP.email });
    expect(req_res.status).toBe(200);
    expect(req_res.body.data.warning).toMatch(/NOT secure/);
    const token = req_res.body.data.insecure_demo_token as string;

    const done = await request(ctx.app).post("/api/auth/password_reset/confirm").send({ token, new_password: "brandnew789" });
    expect(done.status).toBe(200);
    expect((await request(ctx.app).post("/api/auth/login").send({ email: SIGNUP.email, password: "brandnew789" })).status).toBe(200);

    const again = await request(ctx.app).post("/api/auth/password_reset/confirm").send({ token, new_password: "another123" });
    expect(again.status).toBe(400);
  });

  it("rejects an expired token and an unknown email", async () => {
    const ctx = make_app({ FEATURE_PASSWORD_RESET: "true" });
    await request(ctx.app).post("/api/auth/signup").send(SIGNUP);
    const token = (await request(ctx.app).post("/api/auth/password_reset/request").send({ email: SIGNUP.email })).body.data.insecure_demo_token;
    ctx.db.prepare("UPDATE password_reset SET expires_at = '2000-01-01T00:00:00.000Z'").run();
    expect((await request(ctx.app).post("/api/auth/password_reset/confirm").send({ token, new_password: "brandnew789" })).status).toBe(400);
    expect((await request(ctx.app).post("/api/auth/password_reset/request").send({ email: "who@example.com" })).status).toBe(404);
  });
});
