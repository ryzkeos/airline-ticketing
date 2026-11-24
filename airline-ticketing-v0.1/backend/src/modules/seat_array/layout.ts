import { validation_error } from "../../core/errors/app_error.js";
import { format_seat_label } from "./seat_label.js";
import type { AircraftLayoutInput, Cell, CabinInput } from "./types.js";

export const SEAT_LETTERS = "ABCDEFGHIJKL";

/** "2-4-2" becomes [2, 4, 2]. */
export function parse_columns_layout(columns_layout: string): number[] {
  const groups = columns_layout.split("-").map((part) => Number(part));
  if (groups.length === 0 || groups.some((size) => !Number.isInteger(size) || size < 1)) {
    throw validation_error(`columns layout "${columns_layout}" is not valid, use a form like 3-3 or 2-4-2`);
  }
  const seats = groups.reduce((sum, size) => sum + size, 0);
  if (seats > SEAT_LETTERS.length) {
    throw validation_error(`columns layout "${columns_layout}" has more than ${SEAT_LETTERS.length} seats in a row`);
  }
  return groups;
}

/** width in cells: seats plus one aisle cell between each pair of groups. */
export function cabin_width(columns_layout: string): number {
  const groups = parse_columns_layout(columns_layout);
  return groups.reduce((sum, size) => sum + size, 0) + groups.length - 1;
}

/**
 * rows, columns and total seats worked out from the cabins, so an admin only has to
 * describe the cabins and the three numbers can never disagree with them.
 */
export function derive_dimensions(cabins: readonly CabinInput[]): AircraftLayoutInput {
  let rows = 0;
  let columns = 0;
  let total_seats = 0;
  for (const cabin of cabins) {
    const seats_per_row = parse_columns_layout(cabin.columns_layout).reduce((sum, size) => sum + size, 0);
    rows = Math.max(rows, cabin.end_row);
    columns = Math.max(columns, cabin_width(cabin.columns_layout));
    total_seats += (cabin.end_row - cabin.start_row + 1) * seats_per_row;
  }
  return { rows, columns, total_seats };
}

/**
 * build the 2d array for one aircraft: `rows` arrays of `columns` cells.
 * seats are available. aisle gaps and padding are cells marked not_a_seat.
 * a cabin narrower than the aircraft is centered, extra padding goes on the right.
 */
export function build_layout(aircraft: AircraftLayoutInput, cabins: readonly CabinInput[]): Cell[][] {
  if (cabins.length === 0) throw validation_error("an aircraft needs at least one cabin");

  const ordered = [...cabins].sort((a, b) => a.start_row - b.start_row);
  let next_row = 1;
  for (const cabin of ordered) {
    if (cabin.start_row !== next_row) {
      throw validation_error(
        `cabin rows must be continuous, expected ${cabin.class} to start at row ${next_row} but it starts at ${cabin.start_row}`,
      );
    }
    next_row = cabin.end_row + 1;
  }
  if (next_row - 1 !== aircraft.rows) {
    throw validation_error(`cabins cover ${next_row - 1} rows but the aircraft has ${aircraft.rows}`);
  }

  const grid: Cell[][] = [];
  let seat_count = 0;

  for (const cabin of ordered) {
    const groups = parse_columns_layout(cabin.columns_layout);
    const width = cabin_width(cabin.columns_layout);
    if (width > aircraft.columns) {
      throw validation_error(
        `${cabin.class} layout ${cabin.columns_layout} needs ${width} columns but the aircraft has ${aircraft.columns}`,
      );
    }
    const pad_left = Math.floor((aircraft.columns - width) / 2);

    for (let row_number = cabin.start_row; row_number <= cabin.end_row; row_number += 1) {
      const row = row_number - 1;
      const cells: Cell[] = [];
      const add_gap = () => cells.push({ kind: "not_a_seat", row, col: cells.length });

      for (let i = 0; i < pad_left; i += 1) add_gap();

      let letter_index = 0;
      groups.forEach((size, group_index) => {
        if (group_index > 0) add_gap();
        for (let s = 0; s < size; s += 1) {
          const letter = SEAT_LETTERS[letter_index] as string;
          letter_index += 1;
          cells.push({
            kind: "seat",
            row,
            col: cells.length,
            label: format_seat_label(row_number, letter),
            class: cabin.class,
            state: "available",
            hold_expires_at: null,
            held_by: null,
            is_window:
              (group_index === 0 && s === 0) ||
              (group_index === groups.length - 1 && s === size - 1),
            is_aisle:
              (s === 0 && group_index > 0) || (s === size - 1 && group_index < groups.length - 1),
          });
          seat_count += 1;
        }
      });

      while (cells.length < aircraft.columns) add_gap();
      grid.push(cells);
    }
  }

  if (seat_count !== aircraft.total_seats) {
    throw validation_error(`layout has ${seat_count} seats but the aircraft says ${aircraft.total_seats}`);
  }
  return grid;
}
