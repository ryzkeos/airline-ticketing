import { describe, expect, it } from "vitest";
import { admin_agent, make_app, signed_up_agent } from "./helpers/app_helper.js";

const CABINS = [
  { class: "first", start_row: 1, end_row: 1, columns_layout: "1-2-1" },
  { class: "economy", start_row: 2, end_row: 3, columns_layout: "2-4-2" },
];
const rule = (class_name: string, base_price: number) => ({ class: class_name, base_price, cabin_baggage_kg: 7, checked_baggage_kg: 20, is_refundable: true, refund_percent: 70, change_fee: 100000 });

function flight_body(number: string, from: number, to: number, day: string, overrides: Record<string, unknown> = {}) {
  return {
    flight_number: number, airline: "Test Air", aircraft_id: 1, origin_airport_id: from, destination_airport_id: to,
    departure_local: `${day}T09:00`, boarding_local: `${day}T08:20`, checkin_open_local: "2099-02-01T09:00", checkin_close_local: `${day}T07:00`,
    arrival_local: `${day}T10:30`, terminal: "3", gate: "B7", meal_service: "snack",
    pricing: [rule("first", 900000), rule("economy", 300000)],
    seat_extras: [{ type: "window", fee: 20000 }, { type: "aisle", fee: 15000 }],
    ...overrides,
  };
}

const adult = (overrides: object = {}) => ({
  passenger_type: "adult", title: "mr", first_name: "Juan", last_name: "Dela Cruz", date_of_birth: "1990-01-01", gender: "male", nationality: "Filipino",
  id_type: "passport", id_number: "P1234567", id_expiry: "2100-01-01", issuing_country: "Philippines", email: "juan@example.com", phone: "+63 917 123 4567",
  address: "12 Rizal St, Manila", emergency_contact_name: "Maria Dela Cruz", emergency_contact_phone: "+63 917 765 4321", ...overrides,
});
const child = () => adult({ passenger_type: "child", first_name: "Ana", date_of_birth: "2090-01-01", title: "ms" });
const infant = () => adult({ passenger_type: "infant", first_name: "Baby", date_of_birth: "2098-06-01", title: "mx" });

const contact = { contact_name: "Juan Dela Cruz", contact_email: "juan@example.com", contact_phone: "+63 917 123 4567", contact_address: "12 Rizal St, Manila" };
const GOOD_CARD = { method: "card", card_name: "Juan Dela Cruz", card_number: "4242 4242 4242 4242", card_expiry: "12/99", card_cvv: "123" };
const DECLINED_CARD = { ...GOOD_CARD, card_number: "4000000000000002" };

async function setup() {
  const ctx = make_app();
  const { agent: admin } = await admin_agent(ctx);
  await admin.post("/api/admin/airports").send({ code: "MNL", name: "Ninoy Aquino", city: "Manila", country: "Philippines", timezone: "Asia/Manila" });
  await admin.post("/api/admin/airports").send({ code: "CEB", name: "Mactan Cebu", city: "Cebu", country: "Philippines", timezone: "Asia/Manila" });
  await admin.post("/api/admin/aircraft").send({ model: "Test 320", registration: "RP-T001", cabins: CABINS });
  const out = (await admin.post("/api/admin/flights").send(flight_body("PR101", 1, 2, "2099-03-01"))).body.data.id as number;
  const back = (await admin.post("/api/admin/flights").send(flight_body("PR102", 2, 1, "2099-03-05"))).body.data.id as number;
  const wrong_way = (await admin.post("/api/admin/flights").send(flight_body("PR104", 1, 2, "2099-03-06"))).body.data.id as number;
  await admin.post("/api/admin/tax_fees").send({ name: "VAT", category: "tax", type: "percent", value: 12, applies_to: "fare" });
  await admin.post("/api/admin/promo_codes").send({ code: "WELCOME10", discount_type: "percent", value: 10, valid_from: "2020-01-01", valid_to: "2099-12-31", max_uses: 5 });
  const { agent: user, user: me } = await signed_up_agent(ctx, { email: "pax@example.com" });
  const hold = (flight_id: number, seats: string[], who = user) => who.post(`/api/flights/${flight_id}/seats/hold`).send({ seats });
  return { ...ctx, admin, user, me, out, back, wrong_way, hold };
}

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
    expect(res.body.error).toMatchObject({ code: "payment_failed", message: "the card was declined" });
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
    expect(list.body.data[0]).toMatchObject({ id, status: "confirmed", passenger_count: 1, legs: [{ flight_number: "PR101", origin: "MNL", destination: "CEB" }] });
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
