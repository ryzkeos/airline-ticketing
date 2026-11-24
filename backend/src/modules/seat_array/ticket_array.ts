import type { Db } from "../../infrastructure/database/connection.js";
import { ACTIVE_TICKET_STATUSES } from "../../shared/constants/domain.js";
import { binary_search } from "../../shared/utils/array_utils.js";
import { compare_seat_labels } from "./seat_label.js";

export interface SeatedTicket {
  seat_label: string;
}

/**
 * a flight's ticket array: only tickets that have a seat (infants have none),
 * sorted by seat number, so a lookup by seat can use binary search.
 */
export function build_ticket_array<T extends { seat_label: string | null }>(
  tickets: readonly T[],
): Array<T & SeatedTicket> {
  return tickets
    .filter((ticket): ticket is T & SeatedTicket => ticket.seat_label !== null)
    .sort((a, b) => compare_seat_labels(a.seat_label, b.seat_label));
}

/** binary search by seat label. returns undefined when the seat has no ticket. */
export function find_ticket_by_seat<T extends SeatedTicket>(
  sorted: readonly T[],
  seat_label: string,
): T | undefined {
  const index = binary_search(sorted, seat_label, (ticket, label) =>
    compare_seat_labels(ticket.seat_label, label),
  );
  return index === -1 ? undefined : sorted[index];
}

export interface FlightTicketRow {
  id: number;
  ticket_number: string;
  seat_label: string | null;
  class: string;
  status: string;
  passenger_id: number;
  passenger_name: string;
}

/** load the live tickets of one flight and sort them by seat number. */
export function load_ticket_array(db: Db, flight_id: number): Array<FlightTicketRow & SeatedTicket> {
  const placeholders = ACTIVE_TICKET_STATUSES.map(() => "?").join(", ");
  const rows = db
    .prepare(
      `SELECT t.id, t.ticket_number, t.seat_label, t.class, t.status, t.passenger_id,
              TRIM(p.first_name || ' ' || p.last_name) AS passenger_name
         FROM ticket t JOIN passenger p ON p.id = t.passenger_id
        WHERE t.flight_id = ? AND t.status IN (${placeholders})`,
    )
    .all(flight_id, ...ACTIVE_TICKET_STATUSES) as FlightTicketRow[];
  return build_ticket_array(rows);
}

/** seat label to passenger name, for the admin seat map. */
export function passenger_names_by_seat(
  tickets: ReadonlyArray<{ seat_label: string; passenger_name: string }>,
): Map<string, string> {
  return new Map(tickets.map((ticket) => [ticket.seat_label, ticket.passenger_name]));
}
