import { describe, expect, it } from "vitest";
import { admin_agent, make_app, signed_up_agent } from "./helpers/app_helper.js";

const CABINS = [
  { class: "first", start_row: 1, end_row: 1, columns_layout: "1-2-1" },
  { class: "economy", start_row: 2, end_row: 3, columns_layout: "2-4-2" },
];
const rule = (class_name: string, base_price: number) => ({ class: class_name, base_price, cabin_baggage_kg: 7, checked_baggage_kg: 20, is_refundable: true, refund_percent: 70, change_fee: 100000 });

function flight_body(number: string, day: string, hour = "09", overrides: Record<string, unknown> = {}) {
  return {
    flight_number: number, airline: "Test Air", aircraft_id: 1, origin_airport_id: 1, destination_airport_id: 2,
    departure_local: `${day}T${hour}:00`, boarding_local: `${day}T${hour}:00`.replace(`${hour}:00`, `${String(Number(hour) - 1).padStart(2, "0")}:30`),
    checkin_open_local: "2099-02-01T09:00", checkin_close_local: `${day}T${String(Number(hour) - 2).padStart(2, "0")}:00`, arrival_local: `${day}T${String(Number(hour) + 1).padStart(2, "0")}:30`,
    terminal: "3", gate: "B7", meal_service: "snack",
    pricing: [rule("first", 900000), rule("economy", 300000)],
    seat_extras: [{ type: "window", fee: 20000 }, { type: "aisle", fee: 15000 }, { type: "exit_row", fee: 50000 }, { type: "extra_legroom", fee: 30000 }],
    ...overrides,
  };
}

async function setup() {
  const ctx = make_app();
  const { agent: admin } = await admin_agent(ctx);
  await admin.post("/api/admin/airports").send({ code: "MNL", name: "Ninoy Aquino", city: "Manila", country: "Philippines", timezone: "Asia/Manila" });
  await admin.post("/api/admin/airports").send({ code: "CEB", name: "Mactan Cebu", city: "Cebu", country: "Philippines", timezone: "Asia/Manila" });
  await admin.post("/api/admin/aircraft").send({ model: "Test 320", registration: "RP-T001", cabins: CABINS, exit_rows: "3" });
  const a = await admin.post("/api/admin/flights").send(flight_body("PR101", "2099-03-01", "09"));
  const b = await admin.post("/api/admin/flights").send(flight_body("PR103", "2099-03-01", "15", { pricing: [rule("first", 800000), rule("economy", 250000)] }));
  const c = await admin.post("/api/admin/flights").send(flight_body("PR105", "2099-03-03", "09"));
  const { agent: user, user: me } = await signed_up_agent(ctx, { email: "pax@example.com" });
  return { ...ctx, admin, user, me, ids: [a.body.data.id, b.body.data.id, c.body.data.id] as number[] };
}

describe("exit rows on aircraft", () => {
  it("stores and returns exit rows, and refuses rows outside the layout", async () => {
    const { admin } = await setup();
    const detail = await admin.get("/api/admin/aircraft/1");
    expect(detail.body.data.exit_rows).toEqual([3]);
    const bad = await admin.put("/api/admin/aircraft/1").send({ model: "Test 320", registration: "RP-T001", cabins: CABINS, exit_rows: "9" });
    expect(bad.status).toBe(400);
    expect(bad.body.error.details[0].field).toBe("exit_rows");
  });
});

describe("search", () => {
  it("finds flights on a date, sorted by departure, and needs a login", async () => {
    const { user, app } = await setup();
    const res = await user.get("/api/flights/search?origin=mnl&destination=CEB&date=2099-03-01");
    expect(res.status).toBe(200);
    expect(res.body.data.map((f: { flight_number: string }) => f.flight_number)).toEqual(["PR101", "PR103"]);
    expect(res.body.data[0]).toMatchObject({ from_price: 300000, origin: { code: "MNL" } });
    expect(res.body.data[0].seats_left).toMatchObject({ first: 4, economy: 16 });
    const { default: request } = await import("supertest");
    expect((await request(app).get("/api/flights/search?origin=MNL&destination=CEB&date=2099-03-01")).status).toBe(401);
  });

  it("sorts by price, filters by class, price and seats, and handles flexible dates", async () => {
    const { user } = await setup();
    const cheap = await user.get("/api/flights/search?origin=MNL&destination=CEB&date=2099-03-01&sort=price");
    expect(cheap.body.data[0].flight_number).toBe("PR103");
    const capped = await user.get("/api/flights/search?origin=MNL&destination=CEB&date=2099-03-01&max_price=260000");
    expect(capped.body.data.map((f: { flight_number: string }) => f.flight_number)).toEqual(["PR103"]);
    const too_many = await user.get("/api/flights/search?origin=MNL&destination=CEB&date=2099-03-01&passengers=5&seat_class=first");
    expect(too_many.body.data).toEqual([]);
    const flex = await user.get("/api/flights/search?origin=MNL&destination=CEB&date=2099-03-02&flex=1");
    expect(flex.body.data.map((f: { flight_number: string }) => f.flight_number)).toEqual(["PR101", "PR103", "PR105"]);
    expect((await user.get("/api/flights/search?origin=MNL&destination=CEB&date=2099-03-02")).body.data).toEqual([]);
  });

  it("hides cancelled and full flights, and rejects bad input", async () => {
    const { user, db, ids } = await setup();
    db.prepare("UPDATE flight SET status = 'cancelled' WHERE id = ?").run(ids[0]);
    const res = await user.get("/api/flights/search?origin=MNL&destination=CEB&date=2099-03-01");
    expect(res.body.data.map((f: { flight_number: string }) => f.flight_number)).toEqual(["PR103"]);
    expect((await user.get("/api/flights/search?origin=MNL&destination=MNL&date=2099-03-01")).status).toBe(400);
    expect((await user.get("/api/flights/search?origin=MNL&destination=XXX&date=2099-03-01")).status).toBe(404);
    expect((await user.get("/api/flights/search?origin=MNL&destination=CEB&date=bad")).status).toBe(400);
  });
});

describe("flight detail and seats", () => {
  it("returns a flight without staff fields", async () => {
    const { user, ids } = await setup();
    const res = await user.get(`/api/flights/${ids[0]}`);
    expect(res.body.data).toMatchObject({ flight_number: "PR101", origin: { code: "MNL" }, aircraft: { registration: "RP-T001" } });
    expect(res.body.data.usage).toBeUndefined();
    expect(res.body.data.created_by).toBeUndefined();
  });

  it("prices seats: window, aisle, exit row and extra legroom add to the class price", async () => {
    const { user, ids } = await setup();
    const res = await user.get(`/api/flights/${ids[0]}/seats`);
    const fees = res.body.data.seat_fees;
    // row 1 is the first row of the first cabin (extra legroom 30000). in a 1-2-1 cabin
    // the single seat 1A is both a window and an aisle seat, so it earns both extras.
    expect(fees["1A"]).toBe(20000 + 15000 + 30000);
    // row 2 is the first row of economy: legroom. 2A window.
    expect(fees["2A"]).toBe(20000 + 30000);
    // row 3 is an exit row. 3C is an aisle seat in a 2-4-2 cabin.
    expect(fees["3A"]).toBe(20000 + 50000);
    expect(fees["3C"]).toBe(15000 + 50000);
    expect(fees["3D"]).toBe(50000);
    expect(res.body.data.base_prices.economy).toBe(300000);
  });

  it("holds seats, marks them as mine, and replaces the previous selection", async () => {
    const { user, ids, admin } = await setup();
    const id = ids[0];
    const first = await user.post(`/api/flights/${id}/seats/hold`).send({ seats: ["2A", "2B"] });
    expect(first.status).toBe(200);
    expect(first.body.data.held.map((h: { label: string }) => h.label)).toEqual(["2A", "2B"]);

    const second = await user.post(`/api/flights/${id}/seats/hold`).send({ seats: ["2B", "3D"] });
    expect(second.status).toBe(200);
    const view = await user.get(`/api/flights/${id}/seats`);
    expect(view.body.data.my_holds.map((h: { label: string }) => h.label).sort()).toEqual(["2B", "3D"]);
    const cells = view.body.data.seat_map.cells.flat();
    expect(cells.find((c: { label?: string }) => c.label === "2A").state).toBe("available");
    expect(cells.find((c: { label?: string }) => c.label === "2B")).toMatchObject({ state: "held", held_by_me: true });

    // someone else sees it as held, not as theirs, and cannot take it
    const other_ctx = admin;
    const other = await other_ctx.get(`/api/flights/${id}/seats`);
    expect(other.body.data.seat_map.cells.flat().find((c: { label?: string }) => c.label === "2B")).toMatchObject({ state: "held", held_by_me: false });
    const clash = await other_ctx.post(`/api/flights/${id}/seats/hold`).send({ seats: ["2B"] });
    expect(clash.status).toBe(409);
    expect(clash.body.error.code).toBe("seat_unavailable");
  });

  it("holds all or none, and refuses unknown seats and closed flights", async () => {
    const { user, admin, ids, db } = await setup();
    const id = ids[0];
    await admin.post(`/api/flights/${id}/seats/hold`).send({ seats: ["2C"] });
    const mixed = await user.post(`/api/flights/${id}/seats/hold`).send({ seats: ["2A", "2C"] });
    expect(mixed.status).toBe(409);
    const view = await user.get(`/api/flights/${id}/seats`);
    expect(view.body.data.my_holds).toEqual([]);
    expect((await user.post(`/api/flights/${id}/seats/hold`).send({ seats: ["99Z"] })).status).toBe(404);
    db.prepare("UPDATE flight SET status = 'cancelled' WHERE id = ?").run(id);
    expect((await user.post(`/api/flights/${id}/seats/hold`).send({ seats: ["2A"] })).status).toBe(409);
  });

  it("releases all of the viewer's holds", async () => {
    const { user, ids } = await setup();
    await user.post(`/api/flights/${ids[0]}/seats/hold`).send({ seats: ["2A", "2B"] });
    const res = await user.post(`/api/flights/${ids[0]}/seats/release`).send({});
    expect(res.body.data.released).toBe(2);
    expect((await user.get(`/api/flights/${ids[0]}/seats`)).body.data.my_holds).toEqual([]);
  });
});

describe("listing and free text search", () => {
  it("lists every open flight when no filter is given", async () => {
    const { user } = await setup();
    const res = await user.get("/api/flights/search");
    expect(res.status).toBe(200);
    expect(res.body.data.map((f: { flight_number: string }) => f.flight_number)).toEqual(["PR101", "PR103", "PR105"]);
    expect(res.body.data[0].origin.city).toBe("Manila");
  });

  it("treats empty filters as missing and matches text on number, city and code", async () => {
    const { user } = await setup();
    const empty = await user.get("/api/flights/search?origin=&destination=&date=");
    expect(empty.body.data).toHaveLength(3);
    const by_number = await user.get("/api/flights/search?q=pr103");
    expect(by_number.body.data.map((f: { flight_number: string }) => f.flight_number)).toEqual(["PR103"]);
    const by_city = await user.get("/api/flights/search?q=cebu");
    expect(by_city.body.data).toHaveLength(3);
    const none = await user.get("/api/flights/search?q=tokyo");
    expect(none.body.data).toEqual([]);
  });

  it("still filters by one airport or a date alone", async () => {
    const { user } = await setup();
    const day = await user.get("/api/flights/search?date=2099-03-03");
    expect(day.body.data.map((f: { flight_number: string }) => f.flight_number)).toEqual(["PR105"]);
    const reverse = await user.get("/api/flights/search?origin=CEB");
    expect(reverse.body.data).toEqual([]);
  });
});
