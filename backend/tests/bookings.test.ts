import { describe, expect, it } from "vitest";
import { DECLINED_CARD, GOOD_CARD, adult, child, contact, infant, setup } from "./helpers/booking_world.js";

describe("quote", () => {
  it("prices adult, child and infant with seat extras, tax and promo", async () => {
    const { user, out, hold } = await setup();
    await hold(out, ["2A", "2B"]);
    const res = await user.post("/api/bookings/quote").send({
      legs: [{ flight_id: out, seats: ["2A", "2B"] }],
      passengers: [{ passenger_type: "infant" }, { passenger_type: "child" }, { passenger_type: "adult" }],
      promo_code: "welcome10",
    });
    expect(res.status).toBe(200);
    // adult 300000 + window 20000 (2A), child 225000 on 2B (aisle none in 2-4-2? B is aisle: 15000), infant 30000
    const q = res.body.data;
    expect(q.fares).toBe(300000 + 225000 + 30000);
    expect(q.seat_fees).toBe(35000);
    expect(q.taxes).toBe(Math.round(555000 * 0.12));
    expect(q.discount).toBe(Math.round(590000 * 0.1));
    expect(q.total).toBe(q.subtotal + q.taxes + q.fees - q.discount);
    expect(q.promo_code).toBe("WELCOME10");
  });

  it("needs held seats and a valid party", async () => {
    const { user, out, hold } = await setup();
    const none = await user.post("/api/bookings/quote").send({ legs: [{ flight_id: out, seats: ["2A"] }], passengers: [{ passenger_type: "adult" }] });
    expect(none.status).toBe(409);
    await hold(out, ["2A"]);
    const too_many = await user.post("/api/bookings/quote").send({ legs: [{ flight_id: out, seats: ["2A"] }], passengers: [{ passenger_type: "adult" }, { passenger_type: "infant" }, { passenger_type: "infant" }] });
    expect(too_many.status).toBe(400);
    const bad_promo = await user.post("/api/bookings/quote").send({ legs: [{ flight_id: out, seats: ["2A"] }], passengers: [{ passenger_type: "adult" }], promo_code: "NOPE" });
    expect(bad_promo.body.error.details[0].field).toBe("promo_code");
  });
});

describe("create booking", () => {
  it("confirms, books the seats, issues tickets and counts the promo", async () => {
    const { user, db, out, hold, me } = await setup();
    await hold(out, ["2A", "2B"]);
    const res = await user.post("/api/bookings").send({
      trip_type: "one_way", legs: [{ flight_id: out, seats: ["2A", "2B"] }],
      passengers: [infant(), child(), adult()], contact, promo_code: "WELCOME10", payment: GOOD_CARD,
    });
    expect(res.status).toBe(201);
    const booking = res.body.data;
    expect(booking.status).toBe("confirmed");
    expect(booking.pnr).toMatch(/^[A-Z2-9]{6}$/);
    expect(booking.payments).toEqual([expect.objectContaining({ status: "paid", method: "card ending 4242", amount: booking.total })]);
    expect(JSON.stringify(booking)).not.toContain("4242424242424242");

    expect(booking.passengers.map((p: { passenger_type: string }) => p.passenger_type)).toEqual(["adult", "child", "infant"]);
    const infant_row = booking.passengers[2];
    expect(infant_row.linked_adult_id).toBe(booking.passengers[0].id);

    expect(booking.tickets).toHaveLength(3);
    const by_type = Object.fromEntries(booking.tickets.map((t: { passenger_id: number }) => [booking.passengers.find((p: { id: number }) => p.id === t.passenger_id).passenger_type, t]));
    expect(by_type.adult).toMatchObject({ seat_label: "2A", fare: 300000, seat_fee: 20000, baggage_kg: 20, boarding_group: "D", status: "booked" });
    expect(by_type.child).toMatchObject({ seat_label: "2B", fare: 225000 });
    expect(by_type.infant).toMatchObject({ seat_label: null, fare: 30000, seat_fee: 0 });
    expect(by_type.adult.qr_code_data).toContain(booking.pnr);

    expect(db.prepare("SELECT state FROM seat_state WHERE flight_id = ? AND seat_label IN ('2A','2B') ORDER BY seat_label").all(out)).toEqual([{ state: "booked" }, { state: "booked" }]);
    expect(db.prepare("SELECT used_count FROM promo_code").get()).toEqual({ used_count: 1 });
    expect(db.prepare("SELECT body FROM notification WHERE user_id = ?").all(me.id)).toHaveLength(1);
    expect(booking.total).toBe(booking.subtotal + booking.taxes + booking.fees - booking.discount);
  });

  it("refuses seats that are not held by the user", async () => {
    const { user, admin, out, hold } = await setup();
    await hold(out, ["2C"], admin);
    const res = await user.post("/api/bookings").send({ trip_type: "one_way", legs: [{ flight_id: out, seats: ["2C"] }], passengers: [adult()], contact, payment: GOOD_CARD });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe("seat_unavailable");
  });

  it("checks passenger rules: age by type, id validity, passport country", async () => {
    const { user, out, hold } = await setup();
    await hold(out, ["2A", "2B"]);
    const res = await user.post("/api/bookings").send({
      trip_type: "one_way", legs: [{ flight_id: out, seats: ["2A", "2B"] }],
      passengers: [adult({ date_of_birth: "2095-01-01" }), adult({ id_expiry: "2099-02-01", issuing_country: undefined })], contact, payment: GOOD_CARD,
    });
    expect(res.status).toBe(400);
    const fields = res.body.error.details.map((d: { field: string }) => d.field);
    expect(fields).toEqual(expect.arrayContaining(["passengers.0.date_of_birth", "passengers.1.id_expiry", "passengers.1.issuing_country"]));
  });

  it("rejects a bad card number before anything is saved", async () => {
    const { user, db, out, hold } = await setup();
    await hold(out, ["2A"]);
    const res = await user.post("/api/bookings").send({ trip_type: "one_way", legs: [{ flight_id: out, seats: ["2A"] }], passengers: [adult()], contact, payment: { ...GOOD_CARD, card_number: "4242424242424241" } });
    expect(res.status).toBe(400);
    expect(db.prepare("SELECT COUNT(*) AS n FROM booking").get()).toEqual({ n: 0 });
  });

  it("books a round trip, and refuses a return flight that goes the wrong way", async () => {
    const { user, db, out, back, wrong_way, hold } = await setup();
    await hold(out, ["2A"]);
    await hold(wrong_way, ["2A"]);
    const bad = await user.post("/api/bookings").send({ trip_type: "round_trip", legs: [{ flight_id: out, seats: ["2A"] }, { flight_id: wrong_way, seats: ["2A"] }], passengers: [adult()], contact, payment: GOOD_CARD });
    expect(bad.status).toBe(400);
    await hold(back, ["3A"]);
    const res = await user.post("/api/bookings").send({ trip_type: "round_trip", legs: [{ flight_id: out, seats: ["2A"] }, { flight_id: back, seats: ["3A"] }], passengers: [adult()], contact, payment: GOOD_CARD });
    expect(res.status).toBe(201);
    expect(res.body.data.tickets.map((t: { flight_number: string }) => t.flight_number)).toEqual(["PR101", "PR102"]);
    expect(db.prepare("SELECT COUNT(*) AS n FROM seat_state WHERE state = 'booked'").get()).toEqual({ n: 2 });
  });
});

describe("declined payment", () => {
  it("keeps the booking held with the seats, and can be paid again", async () => {
    const { user, db, out, hold } = await setup();
    await hold(out, ["2A"]);
    const body = { trip_type: "one_way", legs: [{ flight_id: out, seats: ["2A"] }], passengers: [adult()], contact, payment: DECLINED_CARD };
    const res = await user.post("/api/bookings").send(body);
    expect(res.status).toBe(402);
    expect(res.body.error).toMatchObject({ code: "payment_failed", message: "The Card Was Declined" });
    const { booking_id } = res.body.error.details;
    expect(db.prepare("SELECT status FROM booking WHERE id = ?").get(booking_id)).toEqual({ status: "held" });
    expect(db.prepare("SELECT status FROM payment WHERE booking_id = ?").all(booking_id)).toEqual([{ status: "failed" }]);
    expect(db.prepare("SELECT state FROM seat_state WHERE flight_id = ? AND seat_label = '2A'").get(out)).toEqual({ state: "held" });
    expect(db.prepare("SELECT COUNT(*) AS n FROM ticket").get()).toEqual({ n: 0 });

    const retry = await user.post(`/api/bookings/${booking_id}/pay`).send({ payment: GOOD_CARD });
    expect(retry.status).toBe(200);
    expect(retry.body.data.status).toBe("confirmed");
    expect(retry.body.data.payments.map((p: { status: string }) => p.status)).toEqual(["failed", "paid"]);
    expect((await user.post(`/api/bookings/${booking_id}/pay`).send({ payment: GOOD_CARD })).status).toBe(409);
  });

  it("cancels the booking and books nothing when a hold was lost before payment", async () => {
    const { user, db, out, back, hold } = await setup();
    await hold(out, ["2A"]);
    await hold(back, ["3A"]);
    const declined = await user.post("/api/bookings").send({ trip_type: "round_trip", legs: [{ flight_id: out, seats: ["2A"] }, { flight_id: back, seats: ["3A"] }], passengers: [adult()], contact, payment: DECLINED_CARD });
    const { booking_id } = declined.body.error.details;
    // the second hold goes away, for example because it expired
    await user.post(`/api/flights/${back}/seats/release`).send({});
    const retry = await user.post(`/api/bookings/${booking_id}/pay`).send({ payment: GOOD_CARD });
    expect(retry.status).toBe(409);
    expect(db.prepare("SELECT status FROM booking WHERE id = ?").get(booking_id)).toEqual({ status: "cancelled" });
    expect(db.prepare("SELECT COUNT(*) AS n FROM seat_state WHERE state = 'booked'").get()).toEqual({ n: 0 });
    expect(db.prepare("SELECT COUNT(*) AS n FROM ticket").get()).toEqual({ n: 0 });
  });
});

describe("my bookings", () => {
  it("lists and shows only the user's own bookings", async () => {
    const ctx = await setup();
    const { user, out, hold, admin } = ctx;
    await hold(out, ["2A"]);
    const made = await user.post("/api/bookings").send({ trip_type: "one_way", legs: [{ flight_id: out, seats: ["2A"] }], passengers: [adult()], contact, payment: { method: "e_wallet" } });
    const id = made.body.data.id;
    const list = await user.get("/api/bookings");
    expect(list.body.data).toHaveLength(1);
    expect(list.body.data[0]).toMatchObject({ id, status: "confirmed", passenger_count: 1, can_cancel: true, legs: [{ flight_number: "PR101", origin: "MNL", destination: "CEB" }] });
    expect((await user.get(`/api/bookings/${id}`)).body.data.tickets[0]).toMatchObject({ flight_number: "PR101", origin_code: "MNL", seat_label: "2A" });
    expect((await admin.get(`/api/bookings/${id}`)).status).toBe(404);
    expect((await admin.get("/api/bookings")).body.data).toEqual([]);
  });

  it("expires old held bookings", async () => {
    const { user, db, out, hold } = await setup();
    await hold(out, ["2A"]);
    const declined = await user.post("/api/bookings").send({ trip_type: "one_way", legs: [{ flight_id: out, seats: ["2A"] }], passengers: [adult()], contact, payment: DECLINED_CARD });
    db.prepare("UPDATE booking SET created_at = '2020-01-01T00:00:00.000Z'").run();
    const list = await user.get("/api/bookings");
    expect(list.body.data[0].status).toBe("cancelled");
    expect(declined.status).toBe(402);
  });
});
