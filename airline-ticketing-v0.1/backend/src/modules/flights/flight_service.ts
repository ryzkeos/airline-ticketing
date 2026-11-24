import type { AppContext } from "../../core/app_context.js";
import { not_found_error } from "../../core/errors/app_error.js";
import { ACTIVE_TICKET_STATUSES, SEAT_CLASSES, type SeatClass } from "../../shared/constants/domain.js";
import { count_available_by_class, get_seat_map } from "../seat_array/index.js";

type Db = AppContext["db"];

export interface FlightRecord {
  id: number;
  flight_number: string;
  airline: string;
  aircraft_id: number;
  origin_airport_id: number;
  destination_airport_id: number;
  departure_at: string;
  arrival_at: string;
  duration_min: number;
  terminal: string;
  gate: string;
  boarding_at: string;
  checkin_open_at: string;
  checkin_close_at: string;
  status: string;
  delay_minutes: number;
  delay_reason: string | null;
  meal_service: string;
  notes: string | null;
  created_by: number | null;
  deleted_at: string | null;
}

export interface ClassPricing {
  class: SeatClass;
  base_price: number;
  cabin_baggage_kg: number;
  checked_baggage_kg: number;
  is_refundable: boolean;
  refund_percent: number;
  change_fee: number;
}

const AIRPORT_COLUMNS = "id, code, name, city, country, timezone";

export function find_flight(db: Db, id: number): FlightRecord | undefined {
  return db.prepare("SELECT * FROM flight WHERE id = ? AND deleted_at IS NULL").get(id) as FlightRecord | undefined;
}

/** price and fare rule of each class, combined into one row per class, in cabin order. */
export function load_pricing(db: Db, flight_id: number): ClassPricing[] {
  const rows = db
    .prepare(
      `SELECT p.class, p.base_price, r.cabin_baggage_kg, r.checked_baggage_kg,
              r.is_refundable, r.refund_percent, r.change_fee
         FROM seat_price p JOIN fare_rule r ON r.flight_id = p.flight_id AND r.class = p.class
        WHERE p.flight_id = ?`,
    )
    .all(flight_id) as (Omit<ClassPricing, "is_refundable"> & { is_refundable: number })[];
  return rows
    .map((row) => ({ ...row, is_refundable: row.is_refundable === 1 }))
    .sort((a, b) => SEAT_CLASSES.indexOf(a.class) - SEAT_CLASSES.indexOf(b.class));
}

export function load_seat_extras(db: Db, flight_id: number): { type: string; fee: number }[] {
  return db.prepare("SELECT type, fee FROM seat_extra WHERE flight_id = ? ORDER BY type").all(flight_id) as { type: string; fee: number }[];
}

/** how many seats of the flight are held, booked or blocked, and how many live tickets exist. */
export function flight_usage(db: Db, flight_id: number) {
  const seats = db
    .prepare(
      `SELECT
         COALESCE(SUM(state = 'held'), 0)    AS held,
         COALESCE(SUM(state = 'booked'), 0)  AS booked,
         COALESCE(SUM(state = 'blocked'), 0) AS blocked,
         COUNT(*)                            AS total
       FROM seat_state WHERE flight_id = ?`,
    )
    .get(flight_id) as { held: number; booked: number; blocked: number; total: number };
  const placeholders = ACTIVE_TICKET_STATUSES.map(() => "?").join(", ");
  const tickets = db
    .prepare(`SELECT COUNT(*) AS n FROM ticket WHERE flight_id = ? AND status IN (${placeholders})`)
    .get(flight_id, ...ACTIVE_TICKET_STATUSES) as { n: number };
  return { ...seats, active_tickets: tickets.n };
}

/**
 * everything one flight needs on screen: both airports, the aircraft, pricing per class,
 * seat extras and seat counts per class. admin screens and the user search both use it.
 */
export function get_flight_detail(db: Db, id: number) {
  const flight = find_flight(db, id);
  if (!flight) throw not_found_error("Flight Not Found");

  const airport = db.prepare(`SELECT ${AIRPORT_COLUMNS} FROM airport WHERE id = ?`);
  const aircraft = db.prepare("SELECT id, model, registration, total_seats FROM aircraft WHERE id = ?").get(flight.aircraft_id);
  const map = get_seat_map(db, id);

  return {
    ...flight,
    origin: airport.get(flight.origin_airport_id),
    destination: airport.get(flight.destination_airport_id),
    aircraft,
    pricing: load_pricing(db, id),
    seat_extras: load_seat_extras(db, id),
    seats_by_class: count_available_by_class(map),
    usage: flight_usage(db, id),
  };
}
