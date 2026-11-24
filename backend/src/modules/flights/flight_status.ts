import { z } from "zod";
import type { AppContext } from "../../core/app_context.js";
import { write_audit_log } from "../../core/audit/audit_log.js";
import { conflict_error, not_found_error, validation_error } from "../../core/errors/app_error.js";
import { FLIGHT_STATUSES } from "../../shared/constants/domain.js";
import { clean_text, title_case } from "../../shared/utils/text_utils.js";
import { refund_for_airline_cancel, taxes_share } from "../cancellations/refund.js";
import { drop_cached_seat_map, get_seat_map, release, type SeatRef } from "../seat_array/index.js";

type Db = AppContext["db"];

/** the status a flight may move to from each status. arrived and cancelled are final. */
export const STATUS_TRANSITIONS: Record<string, readonly string[]> = {
  scheduled: ["delayed", "boarding", "cancelled"],
  delayed: ["scheduled", "delayed", "boarding", "cancelled"],
  boarding: ["departed", "cancelled"],
  departed: ["arrived"],
  arrived: [],
  cancelled: [],
};

export const status_change_schema = z.object({
  status: z.enum(FLIGHT_STATUSES),
  delay_minutes: z.number().int().min(1).max(1440).optional(),
  reason: clean_text(200).optional(),
});
export type StatusChange = z.infer<typeof status_change_schema>;

const ACTIVE = "('booked','checked_in')";

/** notifies every user with an active ticket on the flight, once per booking. */
function notify_passengers(db: Db, flight_id: number, type: string, body: string) {
  const bookings = db
    .prepare(`SELECT DISTINCT b.id, b.user_id, b.pnr FROM ticket t JOIN booking b ON b.id = t.booking_id WHERE t.flight_id = ? AND t.status IN ${ACTIVE}`)
    .all(flight_id) as { id: number; user_id: number; pnr: string }[];
  const insert = db.prepare("INSERT INTO notification (user_id, type, body) VALUES (?, ?, ?)");
  for (const booking of bookings) insert.run(booking.user_id, type, `booking ${booking.pnr}: ${body}`);
}

function refund_all_tickets(db: Db, flight_id: number) {
  const tickets = db
    .prepare(`SELECT t.id, t.booking_id, t.fare, t.seat_fee, t.seat_label, b.taxes FROM ticket t JOIN booking b ON b.id = t.booking_id WHERE t.flight_id = ? AND t.status IN ${ACTIVE}`)
    .all(flight_id) as { id: number; booking_id: number; fare: number; seat_fee: number; seat_label: string | null; taxes: number }[];
  const per_booking = new Map<number, number>();
  const labels: string[] = [];
  for (const ticket of tickets) {
    const all_fares = (db.prepare("SELECT COALESCE(SUM(fare), 0) AS total FROM ticket WHERE booking_id = ?").get(ticket.booking_id) as { total: number }).total;
    const { refund } = refund_for_airline_cancel({ fare: ticket.fare, seat_fee: ticket.seat_fee, taxes_share: taxes_share(ticket.taxes, ticket.fare, all_fares) });
    db.prepare("UPDATE ticket SET status = 'refunded' WHERE id = ?").run(ticket.id);
    per_booking.set(ticket.booking_id, (per_booking.get(ticket.booking_id) ?? 0) + refund);
    if (ticket.seat_label) labels.push(ticket.seat_label);
  }
  for (const [booking_id, amount] of per_booking) {
    const paid = db.prepare("SELECT method FROM payment WHERE booking_id = ? AND status = 'paid' ORDER BY id DESC LIMIT 1").get(booking_id) as { method: string } | undefined;
    db.prepare("INSERT INTO payment (booking_id, method, amount, status, reference) VALUES (?, ?, ?, 'refunded', ?)").run(booking_id, paid?.method ?? "simulated", amount, `REF-FL${flight_id}-${booking_id}`);
    const open = db.prepare("SELECT COUNT(*) AS n FROM ticket WHERE booking_id = ? AND status IN ('booked','checked_in','boarded','no_show')").get(booking_id) as { n: number };
    if (open.n === 0) db.prepare("UPDATE booking SET status = 'refunded' WHERE id = ?").run(booking_id);
  }
  // the seats are free again, for the record. release takes 12 at a time.
  if (labels.length > 0) {
    const map = get_seat_map(db, flight_id);
    const refs: SeatRef[] = [];
    for (const row of map.grid) for (const cell of row) if (cell.kind === "seat" && labels.includes(cell.label)) refs.push({ row: cell.row, col: cell.col });
    for (let start = 0; start < refs.length; start += 12) release(db, flight_id, refs.slice(start, start + 12), { force: true });
  }
  return { tickets: tickets.length, refunded: [...per_booking.values()].reduce((sum, amount) => sum + amount, 0) };
}

/**
 * moves a flight to a new status.
 *  - delayed: needs minutes and a reason, and tells every passenger.
 *  - cancelled: needs a reason, refunds every active ticket in full and tells every passenger.
 *  - departed: passengers who checked in are marked boarded, the others no show.
 * everything is one transaction and is written to the audit log.
 */
export function change_flight_status(db: Db, actor_id: number, flight_id: number, change: StatusChange) {
  try {
    return db
      .transaction(() => {
        const flight = db.prepare("SELECT id, flight_number, status, delay_minutes FROM flight WHERE id = ? AND deleted_at IS NULL").get(flight_id) as
          | { id: number; flight_number: string; status: string; delay_minutes: number }
          | undefined;
        if (!flight) throw not_found_error("Flight Not Found");
        if (!(STATUS_TRANSITIONS[flight.status] ?? []).includes(change.status)) {
          throw conflict_error(`A ${title_case(flight.status)} Flight Cannot Become ${title_case(change.status)}`);
        }
        const problems: { field: string; message: string }[] = [];
        if (change.status === "delayed" && !change.delay_minutes) problems.push({ field: "delay_minutes", message: "Is Required for a Delay" });
        if ((change.status === "delayed" || change.status === "cancelled") && !change.reason) problems.push({ field: "reason", message: "Is Required" });
        if (problems.length > 0) throw validation_error("Some Fields Are Missing or Invalid", problems);

        const delayed = change.status === "delayed";
        db.prepare("UPDATE flight SET status = ?, delay_minutes = ?, delay_reason = ? WHERE id = ?").run(
          change.status,
          delayed ? (change.delay_minutes as number) : 0,
          delayed || change.status === "cancelled" ? (change.reason as string) : null,
          flight_id,
        );

        let refunds: { tickets: number; refunded: number } | undefined;
        if (delayed) {
          notify_passengers(db, flight_id, "flight_delayed", `Flight ${flight.flight_number} Is Delayed by ${change.delay_minutes} Minutes. ${change.reason}`);
        } else if (change.status === "cancelled") {
          notify_passengers(db, flight_id, "flight_cancelled", `Flight ${flight.flight_number} Was Cancelled. ${change.reason}. Your Tickets Are Refunded in Full.`);
          refunds = refund_all_tickets(db, flight_id);
        } else if (change.status === "departed") {
          db.prepare("UPDATE ticket SET status = 'boarded' WHERE flight_id = ? AND status = 'checked_in'").run(flight_id);
          db.prepare("UPDATE ticket SET status = 'no_show' WHERE flight_id = ? AND status = 'booked'").run(flight_id);
        }

        write_audit_log(db, {
          actor_id,
          action: "flight.status_change",
          target_type: "flight",
          target_id: flight_id,
          details: { from: flight.status, to: change.status, delay_minutes: change.delay_minutes, reason: change.reason, refunds },
        });
        return { id: flight_id, status: change.status, delay_minutes: delayed ? (change.delay_minutes as number) : 0, refunds };
      })
      .immediate();
  } catch (caught) {
    drop_cached_seat_map(db, flight_id);
    throw caught;
  }
}
