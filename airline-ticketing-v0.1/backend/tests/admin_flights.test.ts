import { describe, expect, it } from "vitest";
import { book, get_seat_map, hold } from "../src/modules/seat_array/index.js";
import { utc_to_local, local_to_utc } from "../src/shared/utils/time_utils.js";
import { admin_agent, make_app, signed_up_agent } from "./helpers/app_helper.js";

const CABINS = [
  { class: "first", start_row: 1, end_row: 1, columns_layout: "1-2-1" },
  { class: "economy", start_row: 2, end_row: 3, columns_layout: "2-4-2" },
];

const rule = (class_name: string, base_price: number, extra: object = {}) => ({
  class: class_name,
  base_price,
  cabin_baggage_kg: 7,
  checked_baggage_kg: 20,
  is_refundable: true,
  refund_percent: 70,
  change_fee: 100000,
  ...extra,
});

function flight_body(overrides: Record<string, unknown> = {}) {
  return {
    flight_number: "pr 101",
    airline: "Test Air",
    aircraft_id: 1,
    origin_airport_id: 1,
    destination_airport_id: 2,
    departure_local: "2099-03-01T09:00",
    boarding_local: "2099-03-01T08:20",
    checkin_open_local: "2099-02-28T09:00",
    checkin_close_local: "2099-03-01T08:00",
    arrival_local: "2099-03-01T10:30",
    terminal: "3",
    gate: "B7",
    meal_service: "snack",
    pricing: [rule("first", 900000), rule("economy", 300000, { is_refundable: false, refund_percent: 0 })],
    seat_extras: [{ type: "window", fee: 20000 }],
    ...overrides,
  };
}

async function setup() {
  const ctx = make_app();
  const { agent, user } = await admin_agent(ctx);
  await agent.post("/api/admin/airports").send({ code: "MNL", name: "Ninoy Aquino", city: "Manila", country: "Philippines", timezone: "Asia/Manila" });
  await agent.post("/api/admin/airports").send({ code: "CEB", name: "Mactan Cebu", city: "Cebu", country: "Philippines", timezone: "Asia/Manila" });
  await agent.post("/api/admin/aircraft").send({ model: "Test 320", registration: "RP-T001", cabins: CABINS });
  return { ...ctx, agent, user };
}

describe("utc_to_local", () => {
  it("is the reverse of local_to_utc", () => {
    const utc = local_to_utc("2099-03-01T09:00", "Asia/Manila")!;
    expect(utc.toISOString()).toBe("2099-03-01T01:00:00.000Z");
    expect(utc_to_local(utc.toISOString(), "Asia/Manila")).toBe("2099-03-01T09:00");
  });
});

describe("create flight", () => {
  it("stores utc times, works out the duration, adds pricing and creates every seat", async () => {
    const { agent, db, user } = await setup();
    const res = await agent.post("/api/admin/flights").send(flight_body());
    expect(res.status).toBe(201);
    const flight = res.body.data;
    expect(flight).toMatchObject({
      flight_number: "PR101",
      departure_at: "2099-03-01T01:00:00.000Z",
      arrival_at: "2099-03-01T02:30:00.000Z",
      duration_min: 90,
      status: "scheduled",
      created_by: user.id,
      origin: { code: "MNL" },
      destination: { code: "CEB" },
    });
    expect(flight.local.departure_local).toBe("2099-03-01T09:00");
    expect(flight.pricing.map((p: { class: string }) => p.class)).toEqual(["first", "economy"]);
    expect(flight.seats_by_class.first.total).toBe(4);
    expect(flight.seats_by_class.economy.total).toBe(16);
    expect(flight.seat_extras).toEqual([{ type: "window", fee: 20000 }]);
    expect(db.prepare("SELECT COUNT(*) AS n FROM seat_state WHERE flight_id = ?").get(flight.id)).toEqual({ n: 20 });
    expect(db.prepare("SELECT action FROM audit_log WHERE target_type = 'flight'").all()).toEqual([{ action: "flight.create" }]);
  });

  it("rejects a class without a price", async () => {
    const { agent } = await setup();
    const res = await agent.post("/api/admin/flights").send(flight_body({ pricing: [rule("first", 900000)] }));
    expect(res.status).toBe(400);
    expect(res.body.error.details).toContainEqual({ field: "pricing", message: "Economy Needs a Price and Fare Rule" });
  });

  it("rejects bad times and reports all of them", async () => {
    const { agent } = await setup();
    const res = await agent.post("/api/admin/flights").send(
      flight_body({
        arrival_local: "2099-03-01T08:00",
        boarding_local: "2099-03-01T09:30",
        checkin_close_local: "2099-02-27T09:00",
        destination_airport_id: 1,
      }),
    );
    expect(res.status).toBe(400);
    const fields = res.body.error.details.map((d: { field: string }) => d.field);
    expect(fields).toEqual(expect.arrayContaining(["arrival_local", "boarding_local", "checkin_close_local", "destination_airport_id"]));
  });

  it("rejects a departure in the past and a not refundable fare with a refund percent", async () => {
    const { agent } = await setup();
    const past = await agent.post("/api/admin/flights").send(flight_body({ departure_local: "2020-03-01T09:00", boarding_local: "2020-03-01T08:20", checkin_open_local: "2020-02-28T09:00", checkin_close_local: "2020-03-01T08:00", arrival_local: "2020-03-01T10:30" }));
    expect(past.body.error.details).toContainEqual({ field: "departure_local", message: "Must Be in the Future" });
    const bad = await agent.post("/api/admin/flights").send(flight_body({ pricing: [rule("first", 1), rule("economy", 1, { is_refundable: false, refund_percent: 50 })] }));
    expect(bad.body.error.details[0].field).toBe("pricing.1.refund_percent");
  });

  it("refuses the same flight number at the same time", async () => {
    const { agent } = await setup();
    await agent.post("/api/admin/flights").send(flight_body());
    const again = await agent.post("/api/admin/flights").send(flight_body());
    expect(again.status).toBe(409);
  });

  it("is admin only", async () => {
    const ctx = await setup();
    const { agent: user_agent } = await signed_up_agent(ctx, { email: "plain@example.com" });
    expect((await user_agent.post("/api/admin/flights").send(flight_body())).status).toBe(403);
    expect((await user_agent.get("/api/admin/flights")).status).toBe(403);
  });
});

describe("list and read", () => {
  it("filters, pages and sorts by departure", async () => {
    const { agent } = await setup();
    await agent.post("/api/admin/flights").send(flight_body());
    await agent.post("/api/admin/flights").send(
      flight_body({ flight_number: "PR102", departure_local: "2099-03-05T09:00", boarding_local: "2099-03-05T08:20", checkin_open_local: "2099-03-04T09:00", checkin_close_local: "2099-03-05T08:00", arrival_local: "2099-03-05T10:30" }),
    );
    const all = await agent.get("/api/admin/flights?page_size=1");
    expect(all.body.meta).toEqual({ page: 1, page_size: 1, total: 2 });
    expect(all.body.data[0]).toMatchObject({ flight_number: "PR101", origin_code: "MNL", total_seats: 20, booked_seats: 0 });
    const filtered = await agent.get("/api/admin/flights?q=102");
    expect(filtered.body.data.map((f: { flight_number: string }) => f.flight_number)).toEqual(["PR102"]);
    const dated = await agent.get("/api/admin/flights?from=2099-03-04&to=2099-03-06");
    expect(dated.body.meta.total).toBe(1);
  });

  it("returns 404 for an unknown flight", async () => {
    const { agent } = await setup();
    expect((await agent.get("/api/admin/flights/99")).status).toBe(404);
  });
});

describe("edit flight", () => {
  it("updates times and prices and writes an audit entry with the old prices", async () => {
    const { agent, db } = await setup();
    const created = await agent.post("/api/admin/flights").send(flight_body());
    const res = await agent.put(`/api/admin/flights/${created.body.data.id}`).send(
      flight_body({ gate: "C1", pricing: [rule("first", 950000), rule("economy", 310000)] }),
    );
    expect(res.status).toBe(200);
    expect(res.body.data.gate).toBe("C1");
    expect(res.body.data.pricing[0].base_price).toBe(950000);
    const entry = db.prepare("SELECT details FROM audit_log WHERE action = 'flight.update'").get() as { details: string };
    expect(JSON.parse(entry.details).prices_before[0]).toEqual({ class: "first", base_price: 900000 });
  });

  it("refuses to edit a departed flight", async () => {
    const { agent, db } = await setup();
    const created = await agent.post("/api/admin/flights").send(flight_body());
    db.prepare("UPDATE flight SET status = 'departed'").run();
    expect((await agent.put(`/api/admin/flights/${created.body.data.id}`).send(flight_body())).status).toBe(409);
  });

  it("changes the aircraft only while no seat is held or booked", async () => {
    const { agent, db, user } = await setup();
    await agent.post("/api/admin/aircraft").send({ model: "Small", registration: "RP-T002", cabins: [{ class: "first", start_row: 1, end_row: 1, columns_layout: "2-2" }, { class: "economy", start_row: 2, end_row: 2, columns_layout: "3-3" }] });
    const created = await agent.post("/api/admin/flights").send(flight_body());
    const id = created.body.data.id;

    hold(db, id, [{ row: 1, col: 0 }], user.id);
    const refused = await agent.put(`/api/admin/flights/${id}`).send(flight_body({ aircraft_id: 2 }));
    expect(refused.status).toBe(409);

    db.prepare("UPDATE seat_state SET state = 'available', hold_expires_at = NULL, held_by = NULL WHERE flight_id = ?").run(id);
    const ok = await agent.put(`/api/admin/flights/${id}`).send(flight_body({ aircraft_id: 2 }));
    expect(ok.status).toBe(200);
    expect(ok.body.data.aircraft.registration).toBe("RP-T002");
    expect(get_seat_map(db, id).rows).toBe(2);
    expect(ok.body.data.seats_by_class.economy.total).toBe(6);
  });
});

describe("delete flight", () => {
  it("soft deletes a flight with no tickets", async () => {
    const { agent, db } = await setup();
    const created = await agent.post("/api/admin/flights").send(flight_body());
    const id = created.body.data.id;
    expect((await agent.delete(`/api/admin/flights/${id}`)).status).toBe(200);
    expect(db.prepare("SELECT deleted_at FROM flight WHERE id = ?").get(id)).not.toEqual({ deleted_at: null });
    expect((await agent.get(`/api/admin/flights/${id}`)).status).toBe(404);
    expect((await agent.get("/api/admin/flights")).body.meta.total).toBe(0);
    // the number can be used again
    expect((await agent.post("/api/admin/flights").send(flight_body())).status).toBe(201);
  });

  it("rejects delete when seats are booked", async () => {
    const { agent, db, user } = await setup();
    const created = await agent.post("/api/admin/flights").send(flight_body());
    const id = created.body.data.id;
    hold(db, id, [{ row: 1, col: 0 }], user.id);
    book(db, id, [{ row: 1, col: 0 }], user.id);
    expect((await agent.delete(`/api/admin/flights/${id}`)).status).toBe(409);
  });
});
