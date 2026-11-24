import { randomBytes } from "node:crypto";
import type { AppContext } from "../../core/app_context.js";
import { conflict_error, not_found_error, validation_error } from "../../core/errors/app_error.js";
import { drop_cached_seat_map, get_seat_map, release, type SeatRef } from "../seat_array/index.js";
import { BOOKABLE_STATUSES } from "../flights/flight_search_routes.js";
import { refund_for_airline_cancel, refund_for_passenger, taxes_share, type RefundResult } from "./refund.js";
import { title_case } from "../../shared/utils/text_utils.js";

type Db = AppContext["db"];

/** statuses of a ticket that can still be cancelled by the passenger. */
const CANCELLABLE = ["booked", "checked_in"];

interface TicketRow {
  id: number;
  ticket_number: string;
  booking_id: number;
  passenger_id: number;
  flight_id: number;
  seat_label: string | null;
  fare: number;
  seat_fee: number;
  status: string;
  class: string;
  is_refundable: number;
  refund_percent: number;
  change_fee: number;
  flight_number: string;
  flight_status: string;
  departure_at: string;
  passenger_type: string;
  linked_adult_id: number | null;
  first_name: string;
  last_name: string;
}

export interface RefundLine extends RefundResult {
  ticket_id: number;
  ticket_number: string;
  passenger_name: string;
  flight_number: string;
}

export interface RefundPreview {
  lines: RefundLine[];
  total: number;
}

const TICKET_SQL = `
  SELECT t.id, t.ticket_number, t.booking_id, t.passenger_id, t.flight_id, t.seat_label, t.fare, t.seat_fee, t.status, t.class,
         r.is_refundable, r.refund_percent, r.change_fee,
         f.flight_number, f.status AS flight_status, f.departure_at,
         p.passenger_type, p.linked_adult_id, p.first_name, p.last_name
    FROM ticket t
    JOIN flight f ON f.id = t.flight_id
    JOIN passenger p ON p.id = t.passenger_id
    JOIN fare_rule r ON r.flight_id = t.flight_id AND r.class = t.class
   WHERE t.booking_id = ?`;

function load_booking(db: Db, booking_id: number, user_id: number) {
  const booking = db.prepare("SELECT id, pnr, user_id, taxes, status FROM booking WHERE id = ? AND user_id = ?").get(booking_id, user_id) as
    | { id: number; pnr: string; user_id: number; taxes: number; status: string }
    | undefined;
  if (!booking) throw not_found_error("Booking Not Found");
  const tickets = db.prepare(`${TICKET_SQL} ORDER BY t.id`).all(booking_id) as TicketRow[];
  return { booking, tickets, all_fares: tickets.reduce((sum, ticket) => sum + ticket.fare, 0) };
}

/** the tickets a request really covers: an adult's infant on the same flight goes with the adult. */
function pick_tickets(tickets: TicketRow[], ticket_ids: number[] | undefined): TicketRow[] {
  const active = tickets.filter((ticket) => CANCELLABLE.includes(ticket.status));
  if (active.length === 0) throw conflict_error("This Booking Has No Tickets That Can Be Cancelled");
  if (!ticket_ids || ticket_ids.length === 0) return active;

  const chosen = new Set<number>();
  for (const id of ticket_ids) {
    const ticket = active.find((item) => item.id === id);
    if (!ticket) throw validation_error("Some Fields Are Missing or Invalid", [{ field: "ticket_ids", message: `Ticket ${id} Is Not Part of This Booking or Cannot Be Cancelled` }]);
    chosen.add(ticket.id);
    for (const infant of active) {
      if (infant.linked_adult_id === ticket.passenger_id && infant.flight_id === ticket.flight_id) chosen.add(infant.id);
    }
  }
  return active.filter((ticket) => chosen.has(ticket.id));
}

function assert_flights_open(chosen: TicketRow[], now: Date) {
  for (const ticket of chosen) {
    if (!BOOKABLE_STATUSES.includes(ticket.flight_status) || ticket.departure_at <= now.toISOString()) {
      throw conflict_error(`Flight ${ticket.flight_number} Is Closed for Changes, So Its Tickets Can No Longer Be Cancelled Online`);
    }
  }
}

function refund_lines(chosen: TicketRow[], taxes: number, all_fares: number): RefundLine[] {
  return chosen.map((ticket) => {
    const result = refund_for_passenger({
      fare: ticket.fare,
      seat_fee: ticket.seat_fee,
      is_refundable: ticket.is_refundable === 1,
      refund_percent: ticket.refund_percent,
      change_fee: ticket.change_fee,
      taxes_share: taxes_share(taxes, ticket.fare, all_fares),
    });
    return { ...result, ticket_id: ticket.id, ticket_number: ticket.ticket_number, passenger_name: `${ticket.first_name} ${ticket.last_name}`, flight_number: ticket.flight_number };
  });
}

/** what a cancel would refund, with no side effects. */
export function preview_cancel(db: Db, user_id: number, booking_id: number, ticket_ids?: number[], now = new Date()): RefundPreview {
  const { booking, tickets, all_fares } = load_booking(db, booking_id, user_id);
  const chosen = pick_tickets(tickets, ticket_ids);
  assert_flights_open(chosen, now);
  const lines = refund_lines(chosen, booking.taxes, all_fares);
  return { lines, total: lines.reduce((sum, line) => sum + line.refund, 0) };
}

const refund_reference = () => `REF-${randomBytes(5).toString("hex").toUpperCase()}`;

/** frees booked seats. release takes at most 12 seats at a time. */
function free_seats(db: Db, flight_id: number, labels: string[]) {
  if (labels.length === 0) return;
  const map = get_seat_map(db, flight_id);
  const refs: SeatRef[] = [];
  for (const row of map.grid) for (const cell of row) if (cell.kind === "seat" && labels.includes(cell.label)) refs.push({ row: cell.row, col: cell.col });
  for (let start = 0; start < refs.length; start += 12) release(db, flight_id, refs.slice(start, start + 12), { force: true });
}

/** closes a booking when none of its tickets can fly any more. */
function refresh_booking_status(db: Db, booking_id: number) {
  const left = db.prepare("SELECT COUNT(*) AS n FROM ticket WHERE booking_id = ? AND status IN ('booked','checked_in','boarded','no_show')").get(booking_id) as { n: number };
  if (left.n > 0) return;
  const refunded = db.prepare("SELECT COUNT(*) AS n FROM ticket WHERE booking_id = ? AND status = 'refunded'").get(booking_id) as { n: number };
  db.prepare("UPDATE booking SET status = ? WHERE id = ?").run(refunded.n > 0 ? "refunded" : "cancelled", booking_id);
}

/** writes the refund payment row. the method is copied from the payment that was paid. */
function record_refund(db: Db, booking_id: number, amount: number) {
  if (amount <= 0) return;
  const paid = db.prepare("SELECT method FROM payment WHERE booking_id = ? AND status = 'paid' ORDER BY id DESC LIMIT 1").get(booking_id) as { method: string } | undefined;
  db.prepare("INSERT INTO payment (booking_id, method, amount, status, reference) VALUES (?, ?, ?, 'refunded', ?)").run(booking_id, paid?.method ?? "simulated", amount, refund_reference());
}

/**
 * cancels tickets for the passenger, frees their seats and records the refund, all in one transaction.
 * the refund is simulated: a payment row with status refunded, no money moves.
 */
export function cancel_tickets(db: Db, user_id: number, booking_id: number, ticket_ids?: number[], now = new Date()): RefundPreview & { booking_status: string } {
  const flights: number[] = [];
  try {
    return db
      .transaction(() => {
        const { booking, tickets, all_fares } = load_booking(db, booking_id, user_id);
        const chosen = pick_tickets(tickets, ticket_ids);
        assert_flights_open(chosen, now);
        const lines = refund_lines(chosen, booking.taxes, all_fares);
        const total = lines.reduce((sum, line) => sum + line.refund, 0);

        const update = db.prepare("UPDATE ticket SET status = ? WHERE id = ?");
        for (const line of lines) update.run(line.refund > 0 ? "refunded" : "cancelled", line.ticket_id);
        for (const flight_id of new Set(chosen.map((ticket) => ticket.flight_id))) {
          flights.push(flight_id);
          free_seats(db, flight_id, chosen.filter((ticket) => ticket.flight_id === flight_id && ticket.seat_label).map((ticket) => ticket.seat_label as string));
        }
        record_refund(db, booking_id, total);
        refresh_booking_status(db, booking_id);
        db.prepare("INSERT INTO notification (user_id, type, body) VALUES (?, 'booking_cancelled', ?)").run(
          user_id,
          `${chosen.length} Ticket${chosen.length === 1 ? "" : "s"} on Booking ${booking.pnr} Cancelled. Refund: ${(total / 100).toFixed(2)}`,
        );
        const status = (db.prepare("SELECT status FROM booking WHERE id = ?").get(booking_id) as { status: string }).status;
        return { lines, total, booking_status: status };
      })
      .immediate();
  } catch (caught) {
    for (const flight_id of flights) drop_cached_seat_map(db, flight_id);
    throw caught;
  }
}

// check in

export function check_in(db: Db, user_id: number, booking_id: number, flight_id: number, now = new Date()) {
  return db
    .transaction(() => {
      const booking = db.prepare("SELECT id, status FROM booking WHERE id = ? AND user_id = ?").get(booking_id, user_id) as { id: number; status: string } | undefined;
      if (!booking) throw not_found_error("Booking Not Found");
      const flight = db.prepare("SELECT id, flight_number, status, checkin_open_at, checkin_close_at FROM flight WHERE id = ? AND deleted_at IS NULL").get(flight_id) as
        | { id: number; flight_number: string; status: string; checkin_open_at: string; checkin_close_at: string }
        | undefined;
      const tickets = db.prepare("SELECT id, status FROM ticket WHERE booking_id = ? AND flight_id = ?").all(booking_id, flight_id) as { id: number; status: string }[];
      if (!flight || tickets.length === 0) throw not_found_error("No Tickets for That Flight in This Booking");

      const iso = now.toISOString();
      if (!["scheduled", "delayed", "boarding"].includes(flight.status)) throw conflict_error(`Check In Is Closed, Flight ${flight.flight_number} Is ${title_case(flight.status)}`);
      if (iso < flight.checkin_open_at) throw conflict_error(`Check In for Flight ${flight.flight_number} Opens at ${flight.checkin_open_at}`);
      if (iso > flight.checkin_close_at) throw conflict_error(`Check In for Flight ${flight.flight_number} Closed at ${flight.checkin_close_at}`);

      const waiting = tickets.filter((ticket) => ticket.status === "booked");
      if (waiting.length === 0) throw conflict_error("Everyone on This Flight Is Already Checked In, or Cannot Check In");
      const mark = db.prepare("UPDATE ticket SET status = 'checked_in', checked_in_at = ? WHERE id = ?");
      for (const ticket of waiting) mark.run(iso, ticket.id);
      return { checked_in: waiting.length };
    })
    .immediate();
}
