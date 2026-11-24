import request from "supertest";
import { describe, expect, it } from "vitest";
import { admin_agent, make_app, signed_up_agent } from "./helpers/app_helper.js";

const MNL = { code: "mnl", name: "Ninoy Aquino International", city: "Manila", country: "Philippines", timezone: "Asia/Manila" };
const CEB = { code: "CEB", name: "Mactan Cebu International", city: "Cebu", country: "Philippines", timezone: "Asia/Manila" };

describe("airports", () => {
  it("creates, lists, updates and deletes, and writes the audit log", async () => {
    const ctx = make_app();
    const { agent, user } = await admin_agent(ctx);

    const created = await agent.post("/api/admin/airports").send(MNL);
    expect(created.status).toBe(201);
    expect(created.body.data).toMatchObject({ code: "MNL", flight_count: 0 });
    const id = created.body.data.id as number;

    const list = await agent.get("/api/admin/airports");
    expect(list.body.data.map((a: { code: string }) => a.code)).toEqual(["MNL"]);

    const updated = await agent.put(`/api/admin/airports/${id}`).send({ ...MNL, name: "NAIA" });
    expect(updated.status).toBe(200);
    expect(updated.body.data.name).toBe("NAIA");

    expect((await agent.delete(`/api/admin/airports/${id}`)).status).toBe(200);
    expect((await agent.get("/api/admin/airports")).body.data).toEqual([]);

    const log = ctx.db.prepare("SELECT action, actor_id, target_id FROM audit_log ORDER BY id").all();
    expect(log).toEqual([
      { action: "airport.create", actor_id: user.id, target_id: id },
      { action: "airport.update", actor_id: user.id, target_id: id },
      { action: "airport.delete", actor_id: user.id, target_id: id },
    ]);
  });

  it("validates the code, names and time zone", async () => {
    const ctx = make_app();
    const { agent } = await admin_agent(ctx);
    const res = await agent.post("/api/admin/airports").send({ code: "MANILA", name: "", city: "Manila", timezone: "Mars/Base" });
    expect(res.status).toBe(400);
    const fields = (res.body.error.details as Array<{ field: string }>).map((d) => d.field);
    expect(fields).toEqual(expect.arrayContaining(["code", "name", "country", "timezone"]));
  });

  it("refuses a second airport with the same code", async () => {
    const ctx = make_app();
    const { agent } = await admin_agent(ctx);
    await agent.post("/api/admin/airports").send(MNL);
    expect((await agent.post("/api/admin/airports").send({ ...MNL, code: "MNL" })).status).toBe(409);
    const cebu = await agent.post("/api/admin/airports").send(CEB);
    expect((await agent.put(`/api/admin/airports/${cebu.body.data.id}`).send({ ...CEB, code: "MNL" })).status).toBe(409);
  });

  it("answers 404 for an unknown airport and 400 for a bad id", async () => {
    const ctx = make_app();
    const { agent } = await admin_agent(ctx);
    expect((await agent.put("/api/admin/airports/99").send(MNL)).status).toBe(404);
    expect((await agent.delete("/api/admin/airports/99")).status).toBe(404);
    expect((await agent.delete("/api/admin/airports/abc")).status).toBe(400);
  });

  it("will not delete an airport that a flight uses", async () => {
    const ctx = make_app();
    const { agent } = await admin_agent(ctx);
    const a = (await agent.post("/api/admin/airports").send(MNL)).body.data.id;
    const b = (await agent.post("/api/admin/airports").send(CEB)).body.data.id;
    ctx.db.prepare("INSERT INTO aircraft (model, registration, total_seats, rows, columns) VALUES ('A320', 'RP-1', 6, 1, 7)").run();
    ctx.db
      .prepare(
        `INSERT INTO flight (flight_number, airline, aircraft_id, origin_airport_id, destination_airport_id,
          departure_at, arrival_at, duration_min, terminal, gate, boarding_at, checkin_open_at, checkin_close_at, meal_service)
         VALUES ('AT1', 'AT', 1, ?, ?, '2027-03-01T01:00:00.000Z', '2027-03-01T02:00:00.000Z', 60, '1', 'A', 'x', 'y', 'z', 'none')`,
      )
      .run(a, b);
    const res = await agent.delete(`/api/admin/airports/${a}`);
    expect(res.status).toBe(409);
    expect(res.body.error.message).toContain("1 Flight");
    const list = await agent.get("/api/admin/airports");
    expect(list.body.data.find((x: { id: number }) => x.id === a).flight_count).toBe(1);
  });

  it("keeps the admin routes closed to users and visitors, and the read list open to any login", async () => {
    const ctx = make_app();
    const admin = await admin_agent(ctx);
    await admin.agent.post("/api/admin/airports").send(MNL);

    expect((await request(ctx.app).get("/api/admin/airports")).status).toBe(401);
    expect((await request(ctx.app).get("/api/airports")).status).toBe(401);

    const { agent: user } = await signed_up_agent(ctx, { email: "user@example.com" });
    expect((await user.get("/api/admin/airports")).status).toBe(403);
    expect((await user.post("/api/admin/airports").send(CEB)).status).toBe(403);
    expect((await user.delete("/api/admin/airports/1")).status).toBe(403);
    const read = await user.get("/api/airports");
    expect(read.status).toBe(200);
    expect(read.body.data).toHaveLength(1);
    expect(ctx.db.prepare("SELECT COUNT(*) AS n FROM audit_log").get()).toEqual({ n: 1 });
  });
});
