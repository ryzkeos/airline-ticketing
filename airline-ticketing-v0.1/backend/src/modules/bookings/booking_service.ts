import { randomBytes, randomInt } from "node:crypto";
import type { AppContext } from "../../core/app_context.js";
import { conflict_error, not_found_error, payment_failed_error, seat_unavailable_error, validation_error } from "../../core/errors/app_error.js";
import type { PassengerType, SeatClass } from "../../shared/constants/domain.js";
import { BOOKABLE_STATUSES } from "../flights/flight_search_routes.js";
import { make_seat_fee } from "../flights/seat_pricing.js";
import {
  DEFAULT_HOLD_MINUTES,
  book,
  drop_cached_seat_map,
  get_seat_map,
  type SeatMap,
  type SeatRef,
} from "../seat_array/index.js";
import { is_real_date, type CreateBookingInput, type PassengerInput, type PaymentInput } from "./booking_schemas.js";
import { fare_for, price_booking, type PriceBreakdown, type PriceLine, type PromoRule, type TaxFeeRule } from "./pricing.js";

type Db = AppContext["db"];

export interface LegInput {
  flight_id: number;
  seats: string[];
}

interface FlightRow {
  id: number;
  flight_number: string;
  origin_airport_id: number;
  destination_airport_id: number;
  departure_at: string;
  arrival_at: string;
  status: string;
}

interface SeatInfo {
  label: string;
  ref: SeatRef;
  class: SeatClass;
  fee: number;
}

interface LegPlan {
  flight: FlightRow;
  /** seats in the order of the passengers that get a seat (adults and children) */
  seats: SeatInfo[];
}

const BOARDING_GROUP: Record<SeatClass, string> = { first: "A", business: "B", premium_economy: "C", economy: "D" };
/** baggage allowance of an infant ticket, in kg. the fare rules only describe seated passengers. */
const INFANT_BAGGAGE_KG = 10;

const problem = (field: string, message: string) => ({ field, message });
function fail_fields(problems: { field: string; message: string }[]): never {
  throw validation_error("Some Fields Are Missing or Invalid", problems);
}

function find_seat(map: SeatMap, label: string): { ref: SeatRef; class: SeatClass; row: number; is_window: boolean; is_aisle: boolean; held_by: number | null; state: string; hold_expires_at: string | null } | undefined {
  for (const row of map.grid) {
    for (const cell of row) {
      if (cell.kind === "seat" && cell.label === label) {
        return { ref: { row: cell.row, col: cell.col }, class: cell.class, row: cell.row, is_window: cell.is_window, is_aisle: cell.is_aisle, held_by: cell.held_by ?? null, state: cell.state, hold_expires_at: cell.hold_expires_at ?? null };
      }
    }
  }
  return undefined;
}

/**
 * checks the flights and seats of a trip and returns them in order.
 * every seat must be held by this user and not expired. a held seat is the proof that the user
 * chose it, so nobody can book a seat that someone else is holding.
 */
export function plan_legs(db: Db, legs: readonly LegInput[], seated_count: number, user_id: number, trip_type: "one_way" | "round_trip", now = new Date()): LegPlan[] {
  if (legs.length !== (trip_type === "round_trip" ? 2 : 1)) {
    fail_fields([problem("legs", trip_type === "round_trip" ? "a round trip needs 2 flights" : "a one way trip needs 1 flight")]);
  }
  const plans: LegPlan[] = [];
  for (const [index, leg] of legs.entries()) {
    const flight = db
      .prepare("SELECT id, flight_number, origin_airport_id, destination_airport_id, departure_at, arrival_at, status FROM flight WHERE id = ? AND deleted_at IS NULL")
      .get(leg.flight_id) as FlightRow | undefined;
    if (!flight) throw not_found_error(`Flight ${leg.flight_id} Not Found`);
    if (!BOOKABLE_STATUSES.includes(flight.status) || flight.departure_at <= now.toISOString()) {
      throw conflict_error(`Flight ${flight.flight_number} Is No Longer Open for Booking`);
    }
    const labels = [...new Set(leg.seats)];
    if (labels.length !== seated_count || leg.seats.length !== seated_count) {
      fail_fields([problem(`legs.${index}.seats`, `pick exactly ${seated_count} different seat${seated_count === 1 ? "" : "s"}`)]);
    }
    const map = get_seat_map(db, flight.id);
    const fee_for = make_seat_fee(db, flight.id);
    const seats: SeatInfo[] = labels.map((label) => {
      const seat = find_seat(map, label);
      if (!seat) throw not_found_error(`Seat ${label} Not Found on Flight ${flight.flight_number}`);
      const held_by_me = seat.state === "held" && seat.held_by === user_id && seat.hold_expires_at !== null && seat.hold_expires_at > now.toISOString();
      if (!held_by_me) throw seat_unavailable_error(`Seat ${label} on Flight ${flight.flight_number} Is Not Held for You. It May Have Expired, Please Pick It Again`);
      return { label, ref: seat.ref, class: seat.class, fee: fee_for({ row: seat.row, class: seat.class, is_window: seat.is_window, is_aisle: seat.is_aisle }) };
    });
    plans.push({ flight, seats });
  }
  if (plans.length === 2) {
    const [out, back] = plans as [LegPlan, LegPlan];
    if (back.flight.origin_airport_id !== out.flight.destination_airport_id || back.flight.destination_airport_id !== out.flight.origin_airport_id) {
      fail_fields([problem("legs", "the return flight must fly the other way")]);
    }
    if (back.flight.departure_at <= out.flight.arrival_at) fail_fields([problem("legs", "the return flight must leave after the outbound flight arrives")]);
  }
  return plans;
}

/** adults first, then children, then infants. only adults and children get seats. */
function seated(types: readonly PassengerType[]) {
  return types.filter((type) => type !== "infant");
}

export function check_party(types: readonly PassengerType[]) {
  const adults = types.filter((type) => type === "adult").length;
  const infants = types.filter((type) => type === "infant").length;
  const problems: { field: string; message: string }[] = [];
  if (adults < 1) problems.push(problem("passengers", "at least one adult is needed"));
  if (infants > adults) problems.push(problem("passengers", "each infant needs an adult, so infants cannot be more than adults"));
  if (problems.length > 0) fail_fields(problems);
}

function find_promo(db: Db, code: string | undefined, now: Date): (PromoRule & { id: number }) | null {
  if (!code) return null;
  const row = db.prepare("SELECT id, code, discount_type, value, valid_from, valid_to, max_uses, used_count FROM promo_code WHERE code = ?").get(code) as
    | { id: number; code: string; discount_type: "percent" | "fixed"; value: number; valid_from: string; valid_to: string; max_uses: number; used_count: number }
    | undefined;
  const iso = now.toISOString();
  if (!row) fail_fields([problem("promo_code", "this promo code does not exist")]);
  if (iso < row.valid_from || iso > row.valid_to) fail_fields([problem("promo_code", "this promo code is not valid today")]);
  if (row.used_count >= row.max_uses) fail_fields([problem("promo_code", "this promo code has been used up")]);
  return { id: row.id, code: row.code, discount_type: row.discount_type, value: row.value };
}

/** price lines: every passenger on every leg. infants pay on the class of the adult they travel with. */
function build_lines(db: Db, plans: readonly LegPlan[], types: readonly PassengerType[]): PriceLine[] {
  const lines: PriceLine[] = [];
  for (const plan of plans) {
    const prices = new Map(
      (db.prepare("SELECT class, base_price FROM seat_price WHERE flight_id = ?").all(plan.flight.id) as { class: SeatClass; base_price: number }[]).map((row) => [row.class, row.base_price]),
    );
    const adult_seats = plan.seats.filter((_, index) => seated(types)[index] === "adult");
    let seat_index = 0;
    let infant_index = 0;
    for (const type of types) {
      if (type === "infant") {
        const adult_seat = adult_seats[infant_index] as SeatInfo;
        infant_index += 1;
        lines.push({ passenger_type: type, flight_id: plan.flight.id, class: adult_seat.class, base_price: prices.get(adult_seat.class) ?? 0, seat_fee: 0 });
      } else {
        const seat = plan.seats[seat_index] as SeatInfo;
        seat_index += 1;
        lines.push({ passenger_type: type, flight_id: plan.flight.id, class: seat.class, base_price: prices.get(seat.class) ?? 0, seat_fee: seat.fee });
      }
    }
  }
  return lines;
}

export interface Quote extends PriceBreakdown {
  promo_code: string | null;
}

/** the price of a trip for these seats and passengers, with no side effects. */
export function quote_trip(db: Db, input: { legs: LegInput[]; types: PassengerType[]; promo_code?: string; user_id: number; trip_type: "one_way" | "round_trip" }, now = new Date()): Quote & { plans: LegPlan[]; promo_id: number | null } {
  const order: PassengerType[] = ["adult", "child", "infant"];
  const types = [...input.types].sort((a, b) => order.indexOf(a) - order.indexOf(b));
  check_party(types);
  const plans = plan_legs(db, input.legs, seated(types).length, input.user_id, input.trip_type, now);
  const promo = find_promo(db, input.promo_code, now);
  const rules = db.prepare("SELECT name, category, type, value, applies_to FROM tax_fee_config ORDER BY category, name").all() as TaxFeeRule[];
  const breakdown = price_booking(build_lines(db, plans, types), rules, promo);
  return { ...breakdown, promo_code: promo?.code ?? null, plans, promo_id: promo?.id ?? null };
}

const years_between = (from: string, to: string) => {
  const a = new Date(`${from}T00:00:00.000Z`);
  const b = new Date(`${to}T00:00:00.000Z`);
  let years = b.getUTCFullYear() - a.getUTCFullYear();
  if (b.getUTCMonth() < a.getUTCMonth() || (b.getUTCMonth() === a.getUTCMonth() && b.getUTCDate() < a.getUTCDate())) years -= 1;
  return years;
};

/** age and id rules, judged on the day of the last flight of the trip. */
export function check_passengers(passengers: readonly PassengerInput[], last_departure_at: string) {
  const travel_day = last_departure_at.slice(0, 10);
  const problems: { field: string; message: string }[] = [];
  for (const [index, person] of passengers.entries()) {
    const at = (field: string) => `passengers.${index}.${field}`;
    if (!is_real_date(person.date_of_birth)) problems.push(problem(at("date_of_birth"), "is not a real date"));
    else if (person.date_of_birth > travel_day) problems.push(problem(at("date_of_birth"), "cannot be after the travel date"));
    else {
      const age = years_between(person.date_of_birth, travel_day);
      if (person.passenger_type === "infant" && age >= 2) problems.push(problem(at("date_of_birth"), "an infant must be under 2 on the travel date"));
      if (person.passenger_type === "child" && (age < 2 || age > 11)) problems.push(problem(at("date_of_birth"), "a child must be 2 to 11 on the travel date"));
      if (person.passenger_type === "adult" && age < 12) problems.push(problem(at("date_of_birth"), "an adult must be 12 or older on the travel date"));
    }
    if (!is_real_date(person.id_expiry)) problems.push(problem(at("id_expiry"), "is not a real date"));
    else if (person.id_expiry <= travel_day) problems.push(problem(at("id_expiry"), "the id must still be valid on the travel date"));
    if (person.id_type === "passport" && !person.issuing_country) problems.push(problem(at("issuing_country"), "is required for a passport"));
  }
  if (problems.length > 0) fail_fields(problems);
}

// payments (simulated)

export interface PaymentResult {
  ok: boolean;
  method: string;
  reference: string;
  message?: string;
}

/**
 * a pretend payment gateway. nothing is charged and no card is stored.
 * a card ending in 0002 is declined, so the failed path can be tried. everything else succeeds.
 */
export function simulate_payment(payment: PaymentInput, amount: number, now = new Date()): PaymentResult {
  const reference = `SIM-${randomBytes(5).toString("hex").toUpperCase()}`;
  if (payment.method === "e_wallet") return { ok: true, method: "e_wallet", reference };
  const last4 = payment.card_number.slice(-4);
  const method = `card ending ${last4}`;
  const [month, year] = payment.card_expiry.split("/").map(Number) as [number, number];
  const expired = 2000 + year < now.getUTCFullYear() || (2000 + year === now.getUTCFullYear() && month < now.getUTCMonth() + 1);
  if (expired) return { ok: false, method, reference, message: "The Card Has Expired" };
  if (last4 === "0002") return { ok: false, method, reference, message: "The Card Was Declined" };
  void amount;
  return { ok: true, method, reference };
}

// ids

const PNR_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
function new_pnr(db: Db): string {
  for (;;) {
    const pnr = Array.from({ length: 6 }, () => PNR_ALPHABET[randomInt(PNR_ALPHABET.length)]).join("");
    if (!db.prepare("SELECT 1 FROM booking WHERE pnr = ?").get(pnr)) return pnr;
  }
}
function new_ticket_number(db: Db): string {
  for (;;) {
    const number = `TK${Array.from({ length: 11 }, () => randomInt(10)).join("")}`;
    if (!db.prepare("SELECT 1 FROM ticket WHERE ticket_number = ?").get(number)) return number;
  }
}

// create and pay

interface BookingRow {
  id: number;
  pnr: string;
  user_id: number;
  trip_type: "one_way" | "round_trip";
  total: number;
  status: string;
  promo_code: string | null;
  created_at: string;
}

/** held bookings older than the hold time can never be paid, because their seats were freed. */
export function cancel_stale_holds(db: Db, user_id: number, now = new Date()): void {
  const limit = new Date(now.getTime() - (DEFAULT_HOLD_MINUTES + 1) * 60_000).toISOString();
  db.prepare("UPDATE booking SET status = 'cancelled' WHERE user_id = ? AND status = 'held' AND created_at < ?").run(user_id, limit);
}

/** saves the booking as held, with its passengers and legs. nothing is ticketed until it is paid. */
export function create_held_booking(db: Db, user_id: number, input: CreateBookingInput, now = new Date()): { booking_id: number; pnr: string } {
  // adults, then children, then infants: the order seats and infant links follow
  const order: PassengerType[] = ["adult", "child", "infant"];
  const people = [...input.passengers].sort((a, b) => order.indexOf(a.passenger_type) - order.indexOf(b.passenger_type));
  const sorted_types = people.map((person) => person.passenger_type);

  return db
    .transaction(() => {
      const quote = quote_trip(db, { legs: input.legs, types: sorted_types, promo_code: input.promo_code, user_id, trip_type: input.trip_type }, now);
      const last = quote.plans[quote.plans.length - 1] as LegPlan;
      check_passengers(people, last.flight.departure_at);

      const pnr = new_pnr(db);
      const result = db
        .prepare(
          `INSERT INTO booking (pnr, user_id, trip_type, contact_name, contact_email, contact_phone, contact_address,
             subtotal, taxes, fees, discount, promo_code, total, status)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'held')`,
        )
        .run(pnr, user_id, input.trip_type, input.contact.contact_name, input.contact.contact_email, input.contact.contact_phone, input.contact.contact_address, quote.subtotal, quote.taxes, quote.fees, quote.discount, quote.promo_code, quote.total);
      const booking_id = Number(result.lastInsertRowid);

      const insert_passenger = db.prepare(
        `INSERT INTO passenger (booking_id, passenger_type, linked_adult_id, title, first_name, middle_name, last_name, date_of_birth, gender,
           nationality, id_type, id_number, id_expiry, issuing_country, email, phone, address, emergency_contact_name,
           emergency_contact_phone, meal_preference, special_assistance, frequent_flyer_number)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      );
      const adult_ids: number[] = [];
      let infant_index = 0;
      for (const person of people) {
        const linked = person.passenger_type === "infant" ? (adult_ids[infant_index++] ?? null) : null;
        const saved = insert_passenger.run(
          booking_id, person.passenger_type, linked, person.title, person.first_name, person.middle_name ?? null, person.last_name, person.date_of_birth, person.gender,
          person.nationality, person.id_type, person.id_number, person.id_expiry, person.issuing_country ?? null, person.email, person.phone, person.address,
          person.emergency_contact_name, person.emergency_contact_phone, person.meal_preference ?? null, person.special_assistance ?? null, person.frequent_flyer_number ?? null,
        );
        if (person.passenger_type === "adult") adult_ids.push(Number(saved.lastInsertRowid));
      }
      const insert_leg = db.prepare("INSERT INTO booking_leg (booking_id, leg_index, flight_id, seats) VALUES (?, ?, ?, ?)");
      for (const [index, plan] of quote.plans.entries()) insert_leg.run(booking_id, index, plan.flight.id, JSON.stringify(plan.seats.map((seat) => seat.label)));
      return { booking_id, pnr };
    })
    .immediate();
}

/** "declined": the payment was refused. "seats": the seats are no longer held, so the booking is over. */
export type PayOutcome = { paid: true } | { paid: false; reason: "declined" | "seats"; message: string };

/**
 * takes the payment for a held booking. when it is approved, the seats are booked and tickets are issued,
 * all in one transaction, so there is never a payment without tickets or tickets without seats.
 * a declined payment is recorded and the booking stays held, so it can be paid again while the seats are held.
 */
export function pay_booking(db: Db, user_id: number, booking_id: number, payment: PaymentInput, now = new Date()): PayOutcome {
  cancel_stale_holds(db, user_id, now);
  const booking = db.prepare("SELECT * FROM booking WHERE id = ? AND user_id = ?").get(booking_id, user_id) as BookingRow | undefined;
  if (!booking) throw not_found_error("Booking Not Found");
  if (booking.status !== "held") throw conflict_error(booking.status === "cancelled" ? "This Booking Expired. Please Search and Pick Your Seats Again" : "This Booking Is Already Paid");

  const legs = (db.prepare("SELECT flight_id, seats FROM booking_leg WHERE booking_id = ? ORDER BY leg_index").all(booking_id) as { flight_id: number; seats: string }[]).map((leg) => ({
    flight_id: leg.flight_id,
    seats: JSON.parse(leg.seats) as string[],
  }));
  const people = db.prepare("SELECT id, passenger_type, linked_adult_id FROM passenger WHERE booking_id = ? ORDER BY id").all(booking_id) as {
    id: number;
    passenger_type: PassengerType;
    linked_adult_id: number | null;
  }[];

  const touched = legs.map((leg) => leg.flight_id);
  const result = simulate_payment(payment, booking.total, now);
  try {
    return db
      .transaction((): PayOutcome => {
        // the holds are the last check before money is taken
        let plans: LegPlan[];
        try {
          plans = plan_legs(db, legs, people.filter((person) => person.passenger_type !== "infant").length, user_id, booking.trip_type, now);
        } catch (caught) {
          db.prepare("UPDATE booking SET status = 'cancelled' WHERE id = ?").run(booking_id);
          return { paid: false, reason: "seats", message: caught instanceof Error ? caught.message : "Your Seats Are No Longer Held" };
        }
        if (!result.ok) {
          db.prepare("INSERT INTO payment (booking_id, method, amount, status, reference) VALUES (?, ?, ?, 'failed', ?)").run(booking_id, result.method, booking.total, result.reference);
          return { paid: false, reason: "declined", message: result.message ?? "The Payment Failed" };
        }

        if (booking.promo_code) {
          const used = db.prepare("UPDATE promo_code SET used_count = used_count + 1 WHERE code = ? AND used_count < max_uses").run(booking.promo_code);
          if (used.changes === 0) fail_fields([problem("promo_code", "this promo code has just been used up")]);
        }

        const insert_ticket = db.prepare(
          `INSERT INTO ticket (ticket_number, booking_id, passenger_id, flight_id, seat_label, class, fare, seat_fee, baggage_kg, boarding_group, qr_code_data)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        );
        const seated_people = people.filter((person) => person.passenger_type !== "infant");
        for (const plan of plans) {
          book(db, plan.flight.id, plan.seats.map((seat) => seat.ref), user_id, { now });
          const prices = new Map(
            (db.prepare("SELECT class, base_price FROM seat_price WHERE flight_id = ?").all(plan.flight.id) as { class: SeatClass; base_price: number }[]).map((row) => [row.class, row.base_price]),
          );
          const baggage = new Map(
            (db.prepare("SELECT class, checked_baggage_kg FROM fare_rule WHERE flight_id = ?").all(plan.flight.id) as { class: SeatClass; checked_baggage_kg: number }[]).map((row) => [row.class, row.checked_baggage_kg]),
          );
          const seat_of_adult = new Map(seated_people.map((person, index) => [person.id, plan.seats[index] as SeatInfo]));
          for (const person of people) {
            const seat = person.passenger_type === "infant" ? undefined : seat_of_adult.get(person.id);
            const reference_seat = person.passenger_type === "infant" ? (seat_of_adult.get(person.linked_adult_id as number) as SeatInfo) : (seat as SeatInfo);
            const number = new_ticket_number(db);
            insert_ticket.run(
              number, booking_id, person.id, plan.flight.id, seat?.label ?? null, reference_seat.class,
              fare_for(person.passenger_type, prices.get(reference_seat.class) ?? 0), seat?.fee ?? 0,
              person.passenger_type === "infant" ? INFANT_BAGGAGE_KG : (baggage.get(reference_seat.class) ?? 0),
              BOARDING_GROUP[reference_seat.class], `AT1|${booking.pnr}|${number}|${plan.flight.flight_number}|${seat?.label ?? "INFANT"}`,
            );
          }
        }

        db.prepare("INSERT INTO payment (booking_id, method, amount, status, reference) VALUES (?, ?, ?, 'paid', ?)").run(booking_id, result.method, booking.total, result.reference);
        db.prepare("UPDATE booking SET status = 'confirmed' WHERE id = ?").run(booking_id);
        db.prepare("INSERT INTO notification (user_id, type, body) VALUES (?, 'booking_confirmed', ?)").run(user_id, `Your Booking ${booking.pnr} Is Confirmed`);
        return { paid: true };
      })
      .immediate();
  } catch (caught) {
    // the database rolled back, so the seat arrays in memory may be ahead of it
    for (const flight_id of touched) drop_cached_seat_map(db, flight_id);
    throw caught;
  }
}

/** turns a failed outcome into the error the user sees: a refused payment is 402, lost seats are a 409. */
export function throw_if_unpaid(outcome: PayOutcome, booking_id: number, pnr: string): void {
  if (outcome.paid) return;
  const details = { booking_id, pnr };
  if (outcome.reason === "declined") throw payment_failed_error(outcome.message, details);
  throw seat_unavailable_error(outcome.message, details);
}

// reading

export function list_bookings(db: Db, user_id: number, now = new Date()) {
  cancel_stale_holds(db, user_id, now);
  return db
    .prepare(
      `SELECT b.id, b.pnr, b.trip_type, b.total, b.status, b.created_at,
              (SELECT COUNT(*) FROM passenger p WHERE p.booking_id = b.id) AS passenger_count,
              (SELECT GROUP_CONCAT(f.flight_number || ' ' || o.code || '-' || d.code || ' ' || f.departure_at, ';')
                 FROM booking_leg l JOIN flight f ON f.id = l.flight_id
                 JOIN airport o ON o.id = f.origin_airport_id JOIN airport d ON d.id = f.destination_airport_id
                WHERE l.booking_id = b.id ORDER BY l.leg_index) AS legs
         FROM booking b WHERE b.user_id = ? ORDER BY b.created_at DESC, b.id DESC`,
    )
    .all(user_id)
    .map((row) => {
      const booking = row as { legs: string | null } & Record<string, unknown>;
      const legs = (booking.legs ?? "").split(";").filter(Boolean).map((text) => {
        const [flight_number, route, departure_at] = text.split(" ") as [string, string, string];
        const [origin, destination] = route.split("-") as [string, string];
        return { flight_number, origin, destination, departure_at };
      });
      // tickets that can still be cancelled: active, on a flight that has not left
      const open = db
        .prepare(
          `SELECT r.is_refundable FROM ticket t JOIN flight f ON f.id = t.flight_id
             JOIN fare_rule r ON r.flight_id = t.flight_id AND r.class = t.class
            WHERE t.booking_id = ? AND t.status IN ('booked', 'checked_in')
              AND f.departure_at > ? AND f.status IN ('scheduled', 'delayed')`,
        )
        .all(booking.id, now.toISOString()) as { is_refundable: number }[];
      return { ...booking, legs, can_cancel: open.length > 0 && open.some((row) => row.is_refundable === 1) };
    });
}

export function get_booking_detail(db: Db, booking_id: number, user_id?: number) {
  const booking = db.prepare("SELECT * FROM booking WHERE id = ?").get(booking_id) as BookingRow | undefined;
  if (!booking || (user_id !== undefined && booking.user_id !== user_id)) throw not_found_error("Booking Not Found");
  const passengers = db.prepare("SELECT * FROM passenger WHERE booking_id = ? ORDER BY id").all(booking_id);
  const tickets = db
    .prepare(
      `SELECT t.id, t.ticket_number, t.passenger_id, t.flight_id, t.seat_label, t.class, t.fare, t.seat_fee, t.baggage_kg,
              t.boarding_group, t.status, t.qr_code_data, t.issued_at, t.checked_in_at,
              f.flight_number, f.airline, f.departure_at, f.arrival_at, f.boarding_at, f.checkin_open_at, f.checkin_close_at,
              f.terminal, f.gate, f.status AS flight_status, f.delay_minutes,
              o.code AS origin_code, o.city AS origin_city, o.timezone AS origin_timezone,
              d.code AS destination_code, d.city AS destination_city, d.timezone AS destination_timezone
         FROM ticket t JOIN flight f ON f.id = t.flight_id
         JOIN airport o ON o.id = f.origin_airport_id JOIN airport d ON d.id = f.destination_airport_id
        WHERE t.booking_id = ? ORDER BY f.departure_at, t.id`,
    )
    .all(booking_id);
  const payments = db.prepare("SELECT id, method, amount, status, reference, created_at FROM payment WHERE booking_id = ? ORDER BY id").all(booking_id);
  const legs = (db.prepare("SELECT leg_index, flight_id, seats FROM booking_leg WHERE booking_id = ? ORDER BY leg_index").all(booking_id) as { leg_index: number; flight_id: number; seats: string }[]).map((leg) => ({
    ...leg,
    seats: JSON.parse(leg.seats) as string[],
  }));
  return { ...booking, passengers, tickets, payments, legs };
}
