// public surface of the seat_array module. routes and services import from here only.

export { build_layout, cabin_width, derive_dimensions, parse_columns_layout } from "./layout.js";
export { drop_cached_seat_map, init_flight_seats, load_layout_for_flight } from "./store.js";
export {
  count_available_by_class,
  find_adjacent,
  get_seat,
  get_seat_map,
  preview_layout,
  to_seat_map,
} from "./queries.js";
export {
  block,
  book,
  DEFAULT_HOLD_MINUTES,
  MAX_SEATS_PER_REQUEST,
  expire_holds,
  hold,
  release,
  start_hold_sweeper,
  unblock,
} from "./operations.js";
export { rebuild_hold_queue } from "./hold_queue.js";
export {
  build_ticket_array,
  find_ticket_by_seat,
  load_ticket_array,
  passenger_names_by_seat,
} from "./ticket_array.js";
export { compare_seat_labels, parse_seat_label } from "./seat_label.js";
export type {
  AircraftLayoutInput,
  CabinInput,
  Cell,
  NotASeatCell,
  SeatCell,
  SeatCounts,
  SeatMap,
  SeatRef,
} from "./types.js";
export type { SeatMapView, SeatMapCellView } from "./queries.js";
