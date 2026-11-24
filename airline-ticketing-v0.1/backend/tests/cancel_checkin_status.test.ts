import { describe, expect, it } from "vitest";
import { GOOD_CARD, adult, child, contact, flight_body, infant, rule, setup } from "./helpers/booking_world.js";

/** a paid booking: one adult, one child and one infant on the outbound flight. */
async function booked() {
  const world = await setup();
  const { user, out, hold } = world;
  await hold(out, ["2A", "2B"]);
  const res = await user.post("/api/bookings").send({
    trip_type: "one_way", legs: [{ flight_id: out, seats: ["2A", "2B"] }], passengers: [adult(), child(), infant()], contact, payment: GOOD_CARD,
  });
  expect(res.status).toBe(201);
  return { ...world, booking: res.body.data };
}

const ticket_of = (booking: { tickets: { passenger_id: number; id: number }[]; passengers: { id: number; passenger_type: string }[] }, type: string) =>
  booking.tickets.find((t) => booking.passengers.find((p) => p.id === t.passenger_id)?.passenger_type === type)!;

describe("cancel and refund", () => {
  it("previews, then cancels the whole booking with the refund rules", async () => {
    const { user, db, out, booking } = await booked();
    const preview = await user.post(`/api/bookings/${booking.id}/cancel_preview`).send({});
    expect(preview.status).toBe(200);
    // economy fare rule: refundable, 70%, change fee 1000.00 per ticket
    // adult fare 300000: 210000 - 100000 = 110000. child 225000: 157500 - 100000 = 57500. infant 30000: 21000 - 100000 -> 0
    expect(preview.body.data.lines.map((l: { refund: number }) => l.refund)).toEqual([110000, 57500, 0]);
    expect(preview.body.data.total).toBe(167500);
    expect(db.prepare("SELECT COUNT(*) AS n FROM ticket WHERE status = 'booked'").get()).toEqual({ n: 3 });

    const res = await user.post(`/api/bookings/${booking.id}/cancel`).send({});
    expect(res.status).toBe(200);
    expect(res.body.data.total).toBe(167500);
    expect(res.body.data.booking_status).toBe("refunded");
    expect(db.prepare("SELECT status FROM ticket ORDER BY id").all()).toEqual([{ status: "refunded" }, { status: "refunded" }, { status: "cancelled" }]);
    expect(db.prepare("SELECT state FROM seat_state WHERE flight_id = ? AND seat_label IN ('2A','2B')").all(out)).toEqual([{ state: "available" }, { state: "available" }]);
    expect(db.prepare("SELECT status, amount FROM payment WHERE status = 'refunded'").all()).toEqual([{ status: "refunded", amount: 167500 }]);
    // the seats can be bought again
    expect((await user.post(`/api/flights/${out}/seats/hold`).send({ seats: ["2A"] })).status).toBe(200);
  });

  it("a non refundable fare gets only its taxes back", async () => {
    const { user, admin, out, db } = await setup();
    // make economy not refundable on this flight
    const body = flight_body("PR101", 1, 2, "2099-03-01", {
      pricing: [rule("first", 900000), { ...rule("economy", 300000), is_refundable: false, refund_percent: 0 }],
    });
    expect((await admin.put(`/api/admin/flights/${out}`).send(body)).status).toBe(200);
    await user.post(`/api/flights/${out}/seats/hold`).send({ seats: ["2D"] });
    const made = await user.post("/api/bookings").send({ trip_type: "one_way", legs: [{ flight_id: out, seats: ["2D"] }], passengers: [adult()], contact, payment: GOOD_CARD });
    const booking = made.body.data;
    const res = await user.post(`/api/bookings/${booking.id}/cancel`).send({});
    expect(res.body.data.total).toBe(booking.taxes);
    expect(res.body.data.lines[0].rule).toBe("not_refundable");
    expect(db.prepare("SELECT status FROM booking WHERE id = ?").get(booking.id)).toEqual({ status: "refunded" });
  });

  it("cancels one passenger, and an adult's infant goes with them", async () => {
    const { user, booking } = await booked();
    const child_ticket = ticket_of(booking, "child");
    const one = await user.post(`/api/bookings/${booking.id}/cancel`).send({ ticket_ids: [child_ticket.id] });
    expect(one.body.data.booking_status).toBe("confirmed");
    expect(one.body.data.lines).toHaveLength(1);
    const adult_ticket = ticket_of(booking, "adult");
    const two = await user.post(`/api/bookings/${booking.id}/cancel`).send({ ticket_ids: [adult_ticket.id] });
    expect(two.body.data.lines).toHaveLength(2);
    expect(two.body.data.booking_status).toBe("refunded");
    expect((await user.post(`/api/bookings/${booking.id}/cancel`).send({})).status).toBe(409);
  });

  it("is private, validates ticket ids, and refuses once the flight has left", async () => {
    const { user, admin, db, out, booking } = await booked();
    expect((await admin.post(`/api/bookings/${booking.id}/cancel`).send({})).status).toBe(404);
    expect((await user.post(`/api/bookings/${booking.id}/cancel`).send({ ticket_ids: [9999] })).status).toBe(400);
    db.prepare("UPDATE flight SET status = 'boarding' WHERE id = ?").run(out);
    expect((await user.post(`/api/bookings/${booking.id}/cancel`).send({})).status).toBe(409);
  });
});

describe("check in", () => {
  it("opens inside the window and closes outside it", async () => {
    const { user, db, out, booking } = await booked();
    // the world creates flights with the window in the future
    expect((await user.post(`/api/bookings/${booking.id}/check_in`).send({ flight_id: out })).status).toBe(409);
    db.prepare("UPDATE flight SET checkin_open_at = '2020-01-01T00:00:00.000Z' WHERE id = ?").run(out);
    const res = await user.post(`/api/bookings/${booking.id}/check_in`).send({ flight_id: out });
    expect(res.status).toBe(200);
    expect(res.body.data.tickets.map((t: { status: string }) => t.status)).toEqual(["checked_in", "checked_in", "checked_in"]);
    expect(res.body.data.tickets[0].checked_in_at).toBeTruthy();
    expect((await user.post(`/api/bookings/${booking.id}/check_in`).send({ flight_id: out })).status).toBe(409);
    db.prepare("UPDATE ticket SET status = 'booked'").run();
    db.prepare("UPDATE flight SET checkin_close_at = '2020-06-01T00:00:00.000Z' WHERE id = ?").run(out);
    expect((await user.post(`/api/bookings/${booking.id}/check_in`).send({ flight_id: out })).status).toBe(409);
  });
});

describe("flight status changes", () => {
  it("delays with minutes and a reason, and notifies passengers", async () => {
    const { admin, user, db, out, me } = await booked();
    expect((await admin.put(`/api/admin/flights/${out}/status`).send({ status: "delayed" })).status).toBe(400);
    const res = await admin.put(`/api/admin/flights/${out}/status`).send({ status: "delayed", delay_minutes: 45, reason: "weather" });
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ status: "delayed", delay_minutes: 45, delay_reason: "weather" });
    const notes = db.prepare("SELECT type, body FROM notification WHERE user_id = ? AND type = 'flight_delayed'").all(me.id) as { body: string }[];
    expect(notes).toHaveLength(1);
    expect(notes[0]!.body).toContain("45 minutes");
    expect((await user.get("/api/notifications")).body.data.map((n: { type: string }) => n.type)).toContain("flight_delayed");
    // a delayed flight can go back on time
    const back = await admin.put(`/api/admin/flights/${out}/status`).send({ status: "scheduled" });
    expect(back.body.data).toMatchObject({ status: "scheduled", delay_minutes: 0, delay_reason: null });
    expect(db.prepare("SELECT action FROM audit_log WHERE action = 'flight.status_change'").all()).toHaveLength(2);
  });

  it("cancelling a flight refunds every ticket in full", async () => {
    const { admin, db, out, booking } = await booked();
    const res = await admin.put(`/api/admin/flights/${out}/status`).send({ status: "cancelled", reason: "aircraft problem" });
    expect(res.status).toBe(200);
    const expected = booking.tickets.reduce((sum: number, t: { fare: number; seat_fee: number }) => sum + t.fare + t.seat_fee, 0) + booking.taxes;
    expect(db.prepare("SELECT amount FROM payment WHERE status = 'refunded'").get()).toEqual({ amount: expected });
    expect(db.prepare("SELECT DISTINCT status FROM ticket").all()).toEqual([{ status: "refunded" }]);
    expect(db.prepare("SELECT status FROM booking WHERE id = ?").get(booking.id)).toEqual({ status: "refunded" });
    expect(db.prepare("SELECT COUNT(*) AS n FROM notification WHERE type = 'flight_cancelled'").get()).toEqual({ n: 1 });
    // final status
    expect((await admin.put(`/api/admin/flights/${out}/status`).send({ status: "scheduled" })).status).toBe(409);
  });

  it("follows the allowed order, and marks boarded and no show on departure", async () => {
    const { admin, user, db, out, booking } = await booked();
    expect((await admin.put(`/api/admin/flights/${out}/status`).send({ status: "arrived" })).status).toBe(409);
    expect((await admin.put(`/api/admin/flights/${out}/status`).send({ status: "departed" })).status).toBe(409);
    db.prepare("UPDATE flight SET checkin_open_at = '2020-01-01T00:00:00.000Z' WHERE id = ?").run(out);
    const adult_ticket = ticket_of(booking, "adult");
    db.prepare("UPDATE ticket SET status = 'checked_in' WHERE id = ?").run(adult_ticket.id);
    expect((await admin.put(`/api/admin/flights/${out}/status`).send({ status: "boarding" })).status).toBe(200);
    expect((await admin.put(`/api/admin/flights/${out}/status`).send({ status: "departed" })).status).toBe(200);
    const statuses = db.prepare("SELECT id, status FROM ticket ORDER BY id").all() as { id: number; status: string }[];
    expect(statuses.find((t) => t.id === adult_ticket.id)!.status).toBe("boarded");
    expect(statuses.filter((t) => t.status === "no_show")).toHaveLength(2);
    expect((await admin.put(`/api/admin/flights/${out}/status`).send({ status: "arrived" })).status).toBe(200);
    // users cannot change status
    expect((await user.put(`/api/admin/flights/${out}/status`).send({ status: "boarding" })).status).toBe(403);
  });
});

describe("notifications", () => {
  it("lists the user's own and marks them read", async () => {
    const { user, admin } = await booked();
    const list = await user.get("/api/notifications");
    expect(list.body.data[0]).toMatchObject({ type: "booking_confirmed", read: false });
    expect((await admin.get("/api/notifications")).body.data).toEqual([]);
    expect((await user.post("/api/notifications/read_all").send({})).body.data.updated).toBe(1);
    expect((await user.get("/api/notifications")).body.data[0].read).toBe(true);
  });
});
