import { describe, expect, it } from "vitest";
import { csv_cell, to_csv } from "../src/shared/utils/csv_utils.js";
import { GOOD_CARD, adult, child, contact, infant, setup } from "./helpers/booking_world.js";

async function booked() {
  const world = await setup();
  await world.hold(world.out, ["2A", "2B"]);
  const res = await world.user.post("/api/bookings").send({
    trip_type: "one_way", legs: [{ flight_id: world.out, seats: ["2A", "2B"] }], passengers: [adult(), child(), infant()], contact, payment: GOOD_CARD,
  });
  return { ...world, booking: res.body.data };
}

describe("csv", () => {
  it("escapes quotes and commas, and neutralises formulas", () => {
    expect(csv_cell('a "quoted", cell')).toBe('"a ""quoted"", cell"');
    expect(csv_cell("=HYPERLINK(1)")).toBe("'=HYPERLINK(1)");
    expect(csv_cell("+1 555")).toBe("'+1 555");
    expect(csv_cell(-5)).toBe("-5");
    expect(csv_cell(null)).toBe("");
    expect(to_csv(["a", "b"], [[1, "x,y"]])).toBe('a,b\r\n1,"x,y"\r\n');
  });
});

describe("dashboard", () => {
  it("counts money, tickets and occupancy", async () => {
    const { admin, booking, out } = await booked();
    const res = await admin.get("/api/admin/dashboard");
    expect(res.status).toBe(200);
    const d = res.body.data;
    expect(d.revenue).toEqual({ paid: booking.total, refunded: 0, net: booking.total });
    expect(d.tickets_sold).toBe(3);
    expect(d.customers).toBe(1);
    expect(d.bookings_by_status).toEqual({ confirmed: 1 });
    expect(d.top_routes[0]).toEqual({ origin_code: "MNL", destination_code: "CEB", tickets: 3 });
    expect(d.occupancy.find((f: { id: number }) => f.id === out)).toMatchObject({ booked_seats: 2, total_seats: 20 });
    expect(d.recent_bookings[0].pnr).toBe(booking.pnr);
  });

  it("is admin only", async () => {
    const { user } = await booked();
    expect((await user.get("/api/admin/dashboard")).status).toBe(403);
  });

  it("net revenue drops after a refund", async () => {
    const { admin, user, booking } = await booked();
    const cancel = await user.post(`/api/bookings/${booking.id}/cancel`).send({});
    const d = (await admin.get("/api/admin/dashboard")).body.data;
    expect(d.revenue.refunded).toBe(cancel.body.data.total);
    expect(d.revenue.net).toBe(booking.total - cancel.body.data.total);
    expect(d.tickets_sold).toBe(0);
  });
});

describe("flight manifest", () => {
  it("lists tickets in seat order with infants last, and names on the seat map", async () => {
    const { admin, out } = await booked();
    const res = await admin.get(`/api/admin/flights/${out}/manifest`);
    expect(res.status).toBe(200);
    const d = res.body.data;
    expect(d.tickets.map((t: { seat_label: string | null }) => t.seat_label)).toEqual(["2A", "2B", null]);
    expect(d.tickets[0]).toMatchObject({ passenger_type: "adult", first_name: "Juan", status: "booked" });
    expect(d.passenger_names).toEqual({ "2A": "Juan Dela Cruz", "2B": "Ana Dela Cruz" });
    expect(d.seats_by_class.economy.available).toBe(14);
    const filtered = await admin.get(`/api/admin/flights/${out}/manifest?status=checked_in`);
    expect(filtered.body.data.tickets).toEqual([]);
    expect((await admin.get(`/api/admin/flights/${out}/manifest?status=nope`)).status).toBe(400);
  });

  it("exports the manifest as csv", async () => {
    const { admin, out } = await booked();
    const res = await admin.get(`/api/admin/flights/${out}/manifest.csv`);
    expect(res.headers["content-type"]).toContain("text/csv");
    expect(res.headers["content-disposition"]).toContain("manifest_PR101.csv");
    const lines = res.text.trim().split("\r\n");
    expect(lines[0]).toContain("seat,ticket_number,pnr");
    expect(lines).toHaveLength(4);
    expect(lines[1]).toContain("Juan Dela Cruz");
  });
});

describe("blocking seats", () => {
  it("blocks and unblocks available seats and writes the audit log", async () => {
    const { admin, user, out, db } = await booked();
    expect((await admin.post(`/api/admin/flights/${out}/seats/block`).send({ seats: ["3A", "3B"] })).status).toBe(200);
    expect(db.prepare("SELECT state FROM seat_state WHERE flight_id = ? AND seat_label = '3A'").get(out)).toEqual({ state: "blocked" });
    expect((await user.post(`/api/flights/${out}/seats/hold`).send({ seats: ["3A"] })).status).toBe(409);
    expect((await admin.post(`/api/admin/flights/${out}/seats/unblock`).send({ seats: ["3A"] })).status).toBe(200);
    expect(db.prepare("SELECT action FROM audit_log WHERE action LIKE 'seat.%' ORDER BY id").all()).toEqual([{ action: "seat.block" }, { action: "seat.unblock" }]);
  });

  it("refuses booked seats, unknown seats and normal users", async () => {
    const { admin, user, out } = await booked();
    expect((await admin.post(`/api/admin/flights/${out}/seats/block`).send({ seats: ["2A"] })).status).toBe(409);
    expect((await admin.post(`/api/admin/flights/${out}/seats/block`).send({ seats: ["99Z"] })).status).toBe(404);
    expect((await user.post(`/api/admin/flights/${out}/seats/block`).send({ seats: ["3A"] })).status).toBe(403);
  });
});

describe("ticket search, customers and exports", () => {
  it("finds tickets by pnr, number or name", async () => {
    const { admin, booking } = await booked();
    const by_pnr = await admin.get(`/api/admin/tickets?q=${booking.pnr}`);
    expect(by_pnr.body.data).toHaveLength(3);
    const by_name = await admin.get("/api/admin/tickets?q=Ana Dela");
    expect(by_name.body.data).toHaveLength(1);
    expect((await admin.get("/api/admin/tickets?q=x")).status).toBe(400);
  });

  it("lists customers with spend and shows one with bookings", async () => {
    const { admin, booking, me } = await booked();
    const list = await admin.get("/api/admin/customers?q=pax");
    expect(list.body.meta.total).toBe(1);
    expect(list.body.data[0]).toMatchObject({ email: "pax@example.com", booking_count: 1, net_spent: booking.total });
    const detail = await admin.get(`/api/admin/customers/${me.id}`);
    expect(detail.body.data.bookings[0].pnr).toBe(booking.pnr);
    expect(detail.body.data.password_hash).toBeUndefined();
    expect((await admin.get("/api/admin/customers/999")).status).toBe(404);
  });

  it("exports bookings and customers as csv", async () => {
    const { admin, booking } = await booked();
    const bookings = await admin.get("/api/admin/export/bookings.csv");
    expect(bookings.text).toContain(booking.pnr);
    expect(bookings.text.split("\r\n")[0]).toContain("pnr,status");
    const customers = await admin.get("/api/admin/export/customers.csv");
    expect(customers.text).toContain("pax@example.com");
    expect(customers.text).not.toContain("password");
  });
});
