import type { Db } from "../../infrastructure/database/connection.js";
import { SEAT_CLASSES, type SeatClass, type SeatStateName } from "../../shared/constants/domain.js";
import { build_layout, derive_dimensions } from "./layout.js";
import { expire_holds } from "./operations.js";
import { peek_seat_map } from "./store.js";
import type { AircraftLayoutInput, CabinInput, SeatCell, SeatCounts, SeatMap } from "./types.js";

/**
 * the loaded 2d array for a flight. expired holds are released first, so the
 * states you read are current. treat the result as read only: change seats with
 * hold, release, book, block and unblock, never by editing the array.
 */
export function get_seat_map(db: Db, flight_id: number, now: Date = new Date()): SeatMap {
  expire_holds(db, now);
  return peek_seat_map(db, flight_id);
}

/** read one seat by index. undefined when out of range or the cell is not a seat. */
export function get_seat(map: SeatMap, row: number, col: number): SeatCell | undefined {
  const cell = map.grid[row]?.[col];
  return cell && cell.kind === "seat" ? cell : undefined;
}

export function count_available_by_class(map: SeatMap): Record<SeatClass, SeatCounts> {
  const counts = {} as Record<SeatClass, SeatCounts>;
  for (const seat_class of SEAT_CLASSES) {
    counts[seat_class] = { total: 0, available: 0, held: 0, booked: 0, blocked: 0 };
  }
  for (const cells of map.grid) {
    for (const cell of cells) {
      if (cell.kind !== "seat") continue;
      const entry = counts[cell.class];
      entry.total += 1;
      entry[cell.state] += 1;
    }
  }
  return counts;
}

export interface AdjacentOptions {
  /** only look in this cabin */
  class?: SeatClass;
  /** let a group sit on both sides of an aisle in the same row. off by default. */
  across_aisle?: boolean;
}

/**
 * find `count` available seats side by side in one row, scanning from the front.
 * returns copies of the seats, or null when no row has enough room.
 * by default the seats must touch. with across_aisle the aisle gap may sit between them.
 */
export function find_adjacent(
  map: SeatMap,
  count: number,
  options: AdjacentOptions = {},
): SeatCell[] | null {
  if (!Number.isInteger(count) || count < 1) return null;

  for (const cells of map.grid) {
    let run: SeatCell[] = [];
    for (const cell of cells) {
      if (cell.kind === "not_a_seat") {
        if (!options.across_aisle) run = [];
        continue;
      }
      const usable = cell.state === "available" && (!options.class || cell.class === options.class);
      if (!usable) {
        run = [];
        continue;
      }
      run.push(cell);
      if (run.length === count) return run.map((seat) => ({ ...seat }));
    }
  }
  return null;
}

export interface SeatMapCellView {
  type: "seat" | "not_a_seat";
  row: number;
  col: number;
  label?: string;
  class?: SeatClass;
  state?: SeatStateName;
  is_window?: boolean;
  is_aisle?: boolean;
  /** only set when a viewer is given */
  held_by_me?: boolean;
  hold_expires_at?: string;
  /** only set when passenger names are given (admin views) */
  passenger_name?: string;
}

export interface SeatMapView {
  flight_id: number;
  rows: number;
  columns: number;
  cells: SeatMapCellView[][];
  counts_by_class: Record<SeatClass, SeatCounts>;
}

export interface SeatMapViewOptions {
  /** mark this user's own holds, so the screen can show "your seat" */
  viewer_id?: number;
  /** seat label to passenger name, for the admin seat map */
  passenger_by_label?: ReadonlyMap<string, string>;
}

/**
 * the seat map an aircraft would have, without saving anything. it runs the same
 * build_layout that real flights use, so what an admin previews is what passengers get.
 * throws a validation error when the cabins do not make a valid layout.
 */
export function preview_layout(cabins: readonly CabinInput[]): { dimensions: AircraftLayoutInput; seat_map: SeatMapView } {
  const dimensions = derive_dimensions(cabins);
  const grid = build_layout(dimensions, cabins);
  const map: SeatMap = { flight_id: 0, rows: grid.length, columns: dimensions.columns, grid };
  return { dimensions, seat_map: to_seat_map(map) };
}

/**
 * turn the array into plain data for the frontend. it never exposes who holds a seat,
 * only whether the viewer holds it.
 */
export function to_seat_map(map: SeatMap, options: SeatMapViewOptions = {}): SeatMapView {
  const cells = map.grid.map((row_cells) =>
    row_cells.map((cell): SeatMapCellView => {
      if (cell.kind === "not_a_seat") return { type: "not_a_seat", row: cell.row, col: cell.col };

      const view: SeatMapCellView = {
        type: "seat",
        row: cell.row,
        col: cell.col,
        label: cell.label,
        class: cell.class,
        state: cell.state,
        is_window: cell.is_window,
        is_aisle: cell.is_aisle,
      };
      if (options.viewer_id !== undefined && cell.state === "held") {
        view.held_by_me = cell.held_by === options.viewer_id;
        if (view.held_by_me && cell.hold_expires_at) view.hold_expires_at = cell.hold_expires_at;
      }
      const name = options.passenger_by_label?.get(cell.label);
      if (name !== undefined && cell.state === "booked") view.passenger_name = name;
      return view;
    }),
  );
  return {
    flight_id: map.flight_id,
    rows: map.rows,
    columns: map.columns,
    cells,
    counts_by_class: count_available_by_class(map),
  };
}
