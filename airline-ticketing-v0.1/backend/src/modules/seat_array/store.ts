import { AppError, not_found_error } from "../../core/errors/app_error.js";
import type { Db } from "../../infrastructure/database/connection.js";
import type { SeatClass, SeatStateName } from "../../shared/constants/domain.js";
import { build_layout } from "./layout.js";
import type { Cell, CabinInput, SeatCell, SeatMap } from "./types.js";

// one loaded seat map per flight, per database connection.
const caches = new WeakMap<Db, Map<number, SeatMap>>();

function cache_for(db: Db): Map<number, SeatMap> {
  let cache = caches.get(db);
  if (!cache) {
    cache = new Map();
    caches.set(db, cache);
  }
  return cache;
}

/** the empty 2d array for the aircraft assigned to a flight. every seat is available. */
export function load_layout_for_flight(db: Db, flight_id: number): Cell[][] {
  const aircraft = db
    .prepare(
      `SELECT a.id, a.rows, a.columns, a.total_seats
         FROM flight f JOIN aircraft a ON a.id = f.aircraft_id
        WHERE f.id = ?`,
    )
    .get(flight_id) as { id: number; rows: number; columns: number; total_seats: number } | undefined;
  if (!aircraft) throw not_found_error("flight not found");

  const cabins = db
    .prepare("SELECT class, start_row, end_row, columns_layout FROM aircraft_cabin WHERE aircraft_id = ?")
    .all(aircraft.id) as CabinInput[];
  return build_layout(aircraft, cabins);
}

/**
 * create one seat_state row per real seat for a flight. call it once when a flight is created.
 * returns how many rows were created, and 0 when the flight already has seats.
 */
export function init_flight_seats(db: Db, flight_id: number): number {
  const grid = load_layout_for_flight(db, flight_id);
  const created = db.transaction(() => {
    const existing = db
      .prepare("SELECT COUNT(*) AS n FROM seat_state WHERE flight_id = ?")
      .get(flight_id) as { n: number };
    if (existing.n > 0) return 0;

    const insert = db.prepare(
      `INSERT INTO seat_state (flight_id, row, col, seat_label, class, state)
       VALUES (?, ?, ?, ?, ?, 'available')`,
    );
    let count = 0;
    for (const cells of grid) {
      for (const cell of cells) {
        if (cell.kind !== "seat") continue;
        insert.run(flight_id, cell.row, cell.col, cell.label, cell.class);
        count += 1;
      }
    }
    return count;
  }).immediate();
  rebuild_seat_map(db, flight_id);
  return created;
}

interface SeatStateRow {
  row: number;
  col: number;
  seat_label: string;
  class: SeatClass;
  state: SeatStateName;
  hold_expires_at: string | null;
  held_by: number | null;
}

/** read the layout and the stored seat rows, and return a fresh 2d array. */
export function load_seat_map(db: Db, flight_id: number): SeatMap {
  const grid = load_layout_for_flight(db, flight_id);
  const rows = db
    .prepare(
      `SELECT row, col, seat_label, class, state, hold_expires_at, held_by
         FROM seat_state WHERE flight_id = ?`,
    )
    .all(flight_id) as SeatStateRow[];

  const seat_total = grid.reduce(
    (sum, cells) => sum + cells.filter((cell) => cell.kind === "seat").length,
    0,
  );
  if (rows.length !== seat_total) {
    throw new AppError(
      500,
      "internal_error",
      `seat rows for flight ${flight_id} do not match the aircraft layout (${rows.length} stored, ${seat_total} expected)`,
    );
  }

  for (const stored of rows) {
    const cell = grid[stored.row]?.[stored.col];
    if (!cell || cell.kind !== "seat" || cell.label !== stored.seat_label) {
      throw new AppError(
        500,
        "internal_error",
        `seat ${stored.seat_label} of flight ${flight_id} no longer matches the aircraft layout`,
      );
    }
    const seat: SeatCell = cell;
    seat.state = stored.state;
    seat.hold_expires_at = stored.hold_expires_at;
    seat.held_by = stored.held_by;
  }

  return { flight_id, rows: grid.length, columns: grid[0]?.length ?? 0, grid };
}

/** reload a flight from the database and replace the cached array. call after every change. */
export function rebuild_seat_map(db: Db, flight_id: number): SeatMap {
  const map = load_seat_map(db, flight_id);
  cache_for(db).set(flight_id, map);
  return map;
}

/** the cached array, loaded on first use. does not sweep expired holds, use get_seat_map for that. */
export function peek_seat_map(db: Db, flight_id: number): SeatMap {
  return cache_for(db).get(flight_id) ?? rebuild_seat_map(db, flight_id);
}

export function drop_cached_seat_map(db: Db, flight_id: number): void {
  cache_for(db).delete(flight_id);
}
