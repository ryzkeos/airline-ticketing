import type { AppContext } from "../../core/app_context.js";
import type { SeatClass } from "../../shared/constants/domain.js";

type Db = AppContext["db"];

export interface PricedSeat {
  /** zero based row index in the seat array */
  row: number;
  class: SeatClass;
  is_window: boolean;
  is_aisle: boolean;
}

/**
 * the extra fee of a seat, on top of the class base price.
 *  - window and aisle: by seat position.
 *  - exit_row: the rows listed as exit rows on the aircraft.
 *  - extra_legroom: the first row of each cabin (the bulkhead).
 * a seat can earn more than one extra, for example a window seat in an exit row.
 * returns a function, so the database is read once per flight and not once per seat.
 */
export function make_seat_fee(db: Db, flight_id: number): (seat: PricedSeat) => number {
  const extras = new Map(
    (db.prepare("SELECT type, fee FROM seat_extra WHERE flight_id = ?").all(flight_id) as { type: string; fee: number }[]).map((row) => [row.type, row.fee]),
  );
  const aircraft = db
    .prepare("SELECT a.id, a.exit_rows FROM flight f JOIN aircraft a ON a.id = f.aircraft_id WHERE f.id = ?")
    .get(flight_id) as { id: number; exit_rows: string } | undefined;
  const exit_rows = new Set((aircraft?.exit_rows ?? "").split(",").filter(Boolean).map(Number));
  const first_rows = new Set(
    (db.prepare("SELECT start_row FROM aircraft_cabin WHERE aircraft_id = ?").all(aircraft?.id ?? 0) as { start_row: number }[]).map((row) => row.start_row),
  );

  return (seat) => {
    const row_number = seat.row + 1;
    let fee = 0;
    if (seat.is_window) fee += extras.get("window") ?? 0;
    if (seat.is_aisle) fee += extras.get("aisle") ?? 0;
    if (exit_rows.has(row_number)) fee += extras.get("exit_row") ?? 0;
    if (first_rows.has(row_number)) fee += extras.get("extra_legroom") ?? 0;
    return fee;
  };
}
