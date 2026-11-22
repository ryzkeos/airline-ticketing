import type { Db } from "../../infrastructure/database/connection.js";
import { lower_bound } from "../../shared/utils/array_utils.js";

export interface FlightRow {
  id: number;
  flight_number: string;
  airline: string;
  aircraft_id: number;
  origin_airport_id: number;
  destination_airport_id: number;
  /** iso utc string */
  departure_at: string;
  arrival_at: string;
  duration_min: number;
  status: string;
}

const by_departure = (flight: { departure_at: string }, target: string) =>
  flight.departure_at < target ? -1 : flight.departure_at > target ? 1 : 0;

/** all flights that are not deleted, as an array sorted by departure time. */
export function load_sorted_flights(db: Db): FlightRow[] {
  return db
    .prepare(
      `SELECT id, flight_number, airline, aircraft_id, origin_airport_id, destination_airport_id,
              departure_at, arrival_at, duration_min, status
         FROM flight WHERE deleted_at IS NULL ORDER BY departure_at, id`,
    )
    .all() as FlightRow[];
}

/**
 * the slice of a departure sorted array with from_iso <= departure_at < to_iso.
 * two binary searches find the ends, so the cost does not depend on how many
 * flights sit outside the range. the caller then filters this slice
 * (route, class, seats left, price and so on).
 */
export function flights_departing_between<T extends { departure_at: string }>(
  sorted: readonly T[],
  from_iso: string,
  to_iso: string,
): T[] {
  const start = lower_bound(sorted, from_iso, by_departure);
  const end = lower_bound(sorted, to_iso, by_departure, start);
  return sorted.slice(start, end);
}
