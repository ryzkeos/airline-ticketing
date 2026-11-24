import { title_case } from "../shared/utils/format_utils";
export type SeatClass = "first" | "business" | "premium_economy" | "economy";
export type SeatState = "available" | "held" | "booked" | "blocked";

export const SEAT_CLASSES: readonly SeatClass[] = ["first", "business", "premium_economy", "economy"];

export interface SeatCounts {
  total: number;
  available: number;
  held: number;
  booked: number;
  blocked: number;
}

/** one cell of the seat map array, as the backend sends it. */
export interface SeatMapCell {
  type: "seat" | "not_a_seat";
  row: number;
  col: number;
  label?: string;
  class?: SeatClass;
  state?: SeatState;
  is_window?: boolean;
  is_aisle?: boolean;
  held_by_me?: boolean;
  hold_expires_at?: string;
  passenger_name?: string;
}

export interface SeatMapData {
  flight_id: number;
  rows: number;
  columns: number;
  /** cells[row][col] */
  cells: SeatMapCell[][];
  counts_by_class: Record<SeatClass, SeatCounts>;
}

export interface Cabin {
  class: SeatClass;
  start_row: number;
  end_row: number;
  columns_layout: string;
}

export interface AdminAircraft {
  id: number;
  model: string;
  registration: string;
  total_seats: number;
  rows: number;
  columns: number;
  cabins: Cabin[];
  exit_rows: number[];
  flight_count: number;
}

export interface AircraftInput {
  model: string;
  registration: string;
  cabins: Cabin[];
  /** row numbers separated by commas, like 12,13 */
  exit_rows: string;
}

export interface LayoutPreview {
  dimensions: { rows: number; columns: number; total_seats: number };
  seat_map: SeatMapData;
}

export interface AircraftDetail extends AdminAircraft, LayoutPreview {}

export function class_label(seat_class: SeatClass | undefined): string {
  return seat_class ? title_case(seat_class) : "";
}
