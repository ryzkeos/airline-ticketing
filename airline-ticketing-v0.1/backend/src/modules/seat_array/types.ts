import type { SeatClass, SeatStateName } from "../../shared/constants/domain.js";

/** a position in the 2d array. both numbers are zero based. row 0 is seat row 1. */
export interface SeatRef {
  row: number;
  col: number;
}

export interface SeatCell extends SeatRef {
  kind: "seat";
  label: string;
  class: SeatClass;
  state: SeatStateName;
  hold_expires_at: string | null;
  held_by: number | null;
  is_window: boolean;
  is_aisle: boolean;
}

/** an aisle gap or padding. never stored in the database. */
export interface NotASeatCell extends SeatRef {
  kind: "not_a_seat";
}

export type Cell = SeatCell | NotASeatCell;

export interface SeatMap {
  flight_id: number;
  rows: number;
  columns: number;
  /** grid[row][col]. every row has exactly `columns` cells. */
  grid: Cell[][];
}

export interface AircraftLayoutInput {
  rows: number;
  columns: number;
  total_seats: number;
}

export interface CabinInput {
  class: SeatClass;
  /** one based, inclusive */
  start_row: number;
  /** one based, inclusive */
  end_row: number;
  /** for example "3-3" or "2-4-2" */
  columns_layout: string;
}

export interface SeatCounts {
  total: number;
  available: number;
  held: number;
  booked: number;
  blocked: number;
}
