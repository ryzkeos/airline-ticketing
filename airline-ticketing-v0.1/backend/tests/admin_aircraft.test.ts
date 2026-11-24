import { describe, expect, it } from "vitest";
import { derive_dimensions, preview_layout } from "../src/modules/seat_array/index.js";
import { admin_agent, make_app, signed_up_agent } from "./helpers/app_helper.js";

const CABINS = [
  { class: "first", start_row: 1, end_row: 1, columns_layout: "1-2-1" },
  { class: "business", start_row: 2, end_row: 2, columns_layout: "2-2" },
  { class: "premium_economy", start_row: 3, end_row: 4, columns_layout: "2-3-2" },
  { class: "economy", start_row: 5, end_row: 6, columns_layout: "2-4-2" },
];
const AIRCRAFT = { model: "Test 320", registration: "rp-t001", cabins: CABINS };

describe("derive_dimensions and preview_layout", () => {
  it("works out rows, columns and seats from the cabins", () => {
    expect(derive_dimensions(CABINS as never)).toEqual({ rows: 6, columns: 10, total_seats: 38 });
  });

  it("builds the seat map with the real layout code", () => {
    const { dimensions, seat_map } = preview_layout(CABINS as never);
    expect(dimensions.total_seats).toBe(38);
    expect(seat_map.cells).toHaveLength(6);
    expect(seat_map.cells[4]![0]).toMatchObject({ type: "seat", label: "5A", class: "economy", state: "available" });
    expect(seat_map.cells[4]![2]).toMatchObject({ type: "not_a_seat" });
    expect(seat_map.counts_by_class.economy.total).toBe(16);
  });
});

describe("aircraft routes", () => {
  it("creates an aircraft with cabins and derives the totals", async () => {
    const ctx = make_app();
    const { agent, user } = await admin_agent(ctx);
    const res = await agent.post("/api/admin/aircraft").send(AIRCRAFT);
    expect(res.status).toBe(201);
    expect(res.body.data).toMatchObject({ registration: "RP-T001", total_seats: 38, rows: 6, columns: 10, flight_count: 0 });
    expect(res.body.data.cabins.map((c: { class: string }) => c.class)).toEqual(["first", "business", "premium_economy", "economy"]);
    expect(ctx.db.prepare("SELECT action, actor_id FROM audit_log").all()).toEqual([{ action: "aircraft.create", actor_id: user.id }]);
  });

  it("returns the aircraft with its seat map array", async () => {
    const ctx = make_app();
    const { agent } = await admin_agent(ctx);
    const created = await agent.post("/api/admin/aircraft").send(AIRCRAFT);
    const res = await agent.get(`/api/admin/aircraft/${created.body.data.id}`);
    expect(res.status).toBe(200);
    expect(res.body.data.seat_map.cells).toHaveLength(6);
    // the narrow first class cabin is centered: two padding cells, then seat 1A
    expect(res.body.data.seat_map.cells[0][0]).toMatchObject({ type: "not_a_seat" });
    expect(res.body.data.seat_map.cells[0][2]).toMatchObject({ type: "seat", label: "1A" });
    expect(res.body.data.dimensions.total_seats).toBe(38);
  });

  it("previews a layout without saving it, and explains a bad layout", async () => {
    const ctx = make_app();
    const { agent } = await admin_agent(ctx);
    const ok = await agent.post("/api/admin/aircraft/preview").send({ cabins: CABINS });
    expect(ok.status).toBe(200);
    expect(ok.body.data.seat_map.counts_by_class.first.total).toBe(4);
    expect(ctx.db.prepare("SELECT COUNT(*) AS n FROM aircraft").get()).toEqual({ n: 0 });

    const gap = await agent.post("/api/admin/aircraft/preview").send({
      cabins: [
        { class: "first", start_row: 1, end_row: 1, columns_layout: "2-2" },
        { class: "economy", start_row: 3, end_row: 4, columns_layout: "3-3" },
      ],
    });
    expect(gap.status).toBe(400);
    expect(gap.body.error.message).toMatch(/continuous/i);
  });

  it("rejects bad cabins: reversed rows, repeated class, bad pattern, too many seats in a row", async () => {
    const ctx = make_app();
    const { agent } = await admin_agent(ctx);
    const send = (cabins: unknown) => agent.post("/api/admin/aircraft").send({ ...AIRCRAFT, cabins });
    expect((await send([{ class: "economy", start_row: 5, end_row: 2, columns_layout: "3-3" }])).status).toBe(400);
    expect((await send([{ class: "economy", start_row: 1, end_row: 2, columns_layout: "3-3" }, { class: "economy", start_row: 3, end_row: 4, columns_layout: "3-3" }])).status).toBe(400);
    expect((await send([{ class: "economy", start_row: 1, end_row: 2, columns_layout: "3x3" }])).status).toBe(400);
    expect((await send([{ class: "economy", start_row: 1, end_row: 2, columns_layout: "6-6-6" }])).status).toBe(400);
    expect((await send([])).status).toBe(400);
    expect((await agent.post("/api/admin/aircraft").send({ ...AIRCRAFT, model: "", registration: "!" })).status).toBe(400);
    expect(ctx.db.prepare("SELECT COUNT(*) AS n FROM aircraft").get()).toEqual({ n: 0 });
  });

  it("refuses a repeated registration", async () => {
    const ctx = make_app();
    const { agent } = await admin_agent(ctx);
    await agent.post("/api/admin/aircraft").send(AIRCRAFT);
    expect((await agent.post("/api/admin/aircraft").send(AIRCRAFT)).status).toBe(409);
  });

  it("updates name and layout while no flight uses the aircraft", async () => {
    const ctx = make_app();
    const { agent } = await admin_agent(ctx);
    const id = (await agent.post("/api/admin/aircraft").send(AIRCRAFT)).body.data.id;
    const res = await agent.put(`/api/admin/aircraft/${id}`).send({
      model: "Test 321",
      registration: "RP-T001",
      cabins: [{ class: "economy", start_row: 1, end_row: 3, columns_layout: "3-3" }],
    });
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ model: "Test 321", total_seats: 18, rows: 3, columns: 7 });
    expect(res.body.data.cabins).toHaveLength(1);
  });

  it("allows a rename but not a layout change once a flight uses the aircraft", async () => {
    const ctx = make_app();
    const { agent } = await admin_agent(ctx);
    const id = (await agent.post("/api/admin/aircraft").send(AIRCRAFT)).body.data.id;
    ctx.db.prepare("INSERT INTO airport (code, name, city, country, timezone) VALUES ('MNL','a','b','c','Asia/Manila'), ('CEB','a','b','c','Asia/Manila')").run();
    ctx.db
      .prepare(
        `INSERT INTO flight (flight_number, airline, aircraft_id, origin_airport_id, destination_airport_id,
          departure_at, arrival_at, duration_min, terminal, gate, boarding_at, checkin_open_at, checkin_close_at, meal_service)
         VALUES ('AT1', 'AT', ?, 1, 2, '2027-03-01T01:00:00.000Z', '2027-03-01T02:00:00.000Z', 60, '1', 'A', 'x', 'y', 'z', 'none')`,
      )
      .run(id);

    const rename = await agent.put(`/api/admin/aircraft/${id}`).send({ ...AIRCRAFT, model: "Renamed" });
    expect(rename.status).toBe(200);
    expect(rename.body.data.model).toBe("Renamed");
    expect(rename.body.data.flight_count).toBe(1);

    const relayout = await agent.put(`/api/admin/aircraft/${id}`).send({
      ...AIRCRAFT,
      cabins: [{ class: "economy", start_row: 1, end_row: 2, columns_layout: "3-3" }],
    });
    expect(relayout.status).toBe(409);
    expect(relayout.body.error.message).toMatch(/1 flight/i);

    expect((await agent.delete(`/api/admin/aircraft/${id}`)).status).toBe(409);
  });

  it("deletes an unused aircraft together with its cabins", async () => {
    const ctx = make_app();
    const { agent } = await admin_agent(ctx);
    const id = (await agent.post("/api/admin/aircraft").send(AIRCRAFT)).body.data.id;
    expect((await agent.delete(`/api/admin/aircraft/${id}`)).status).toBe(200);
    expect(ctx.db.prepare("SELECT COUNT(*) AS n FROM aircraft_cabin").get()).toEqual({ n: 0 });
    expect((await agent.get(`/api/admin/aircraft/${id}`)).status).toBe(404);
    expect((await agent.delete(`/api/admin/aircraft/${id}`)).status).toBe(404);
  });

  it("is closed to normal users", async () => {
    const ctx = make_app();
    const { agent } = await signed_up_agent(ctx);
    expect((await agent.get("/api/admin/aircraft")).status).toBe(403);
    expect((await agent.post("/api/admin/aircraft").send(AIRCRAFT)).status).toBe(403);
    expect((await agent.post("/api/admin/aircraft/preview").send({ cabins: CABINS })).status).toBe(403);
  });
});
