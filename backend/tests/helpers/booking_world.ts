import { admin_agent, make_app, signed_up_agent } from "./app_helper.js";

export const CABINS = [
  { class: "first", start_row: 1, end_row: 1, columns_layout: "1-2-1" },
  { class: "economy", start_row: 2, end_row: 3, columns_layout: "2-4-2" },
];
export const rule = (class_name: string, base_price: number) => ({ class: class_name, base_price, cabin_baggage_kg: 7, checked_baggage_kg: 20, is_refundable: true, refund_percent: 70, change_fee: 100000 });

export function flight_body(number: string, from: number, to: number, day: string, overrides: Record<string, unknown> = {}) {
  return {
    flight_number: number, airline: "Test Air", aircraft_id: 1, origin_airport_id: from, destination_airport_id: to,
    departure_local: `${day}T09:00`, boarding_local: `${day}T08:20`, checkin_open_local: "2099-02-01T09:00", checkin_close_local: `${day}T07:00`,
    arrival_local: `${day}T10:30`, terminal: "3", gate: "B7", meal_service: "snack",
    pricing: [rule("first", 900000), rule("economy", 300000)],
    seat_extras: [{ type: "window", fee: 20000 }, { type: "aisle", fee: 15000 }],
    ...overrides,
  };
}

export const adult = (overrides: object = {}) => ({
  passenger_type: "adult", title: "mr", first_name: "Juan", last_name: "Dela Cruz", date_of_birth: "1990-01-01", gender: "male", nationality: "Filipino",
  id_type: "passport", id_number: "P1234567", id_expiry: "2100-01-01", issuing_country: "Philippines", email: "juan@example.com", phone: "+63 917 123 4567",
  address: "12 Rizal St, Manila", emergency_contact_name: "Maria Dela Cruz", emergency_contact_phone: "+63 917 765 4321", ...overrides,
});
export const child = () => adult({ passenger_type: "child", first_name: "Ana", date_of_birth: "2090-01-01", title: "ms" });
export const infant = () => adult({ passenger_type: "infant", first_name: "Baby", date_of_birth: "2098-06-01", title: "mx" });

export const contact = { contact_name: "Juan Dela Cruz", contact_email: "juan@example.com", contact_phone: "+63 917 123 4567", contact_address: "12 Rizal St, Manila" };
export const GOOD_CARD = { method: "card", card_name: "Juan Dela Cruz", card_number: "4242 4242 4242 4242", card_expiry: "12/99", card_cvv: "123" };
export const DECLINED_CARD = { ...GOOD_CARD, card_number: "4000000000000002" };

export async function setup() {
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

