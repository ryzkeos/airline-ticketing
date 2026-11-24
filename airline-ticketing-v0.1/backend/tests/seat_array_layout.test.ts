import { describe, expect, it } from "vitest";
import {
  build_layout,
  cabin_width,
  compare_seat_labels,
  parse_columns_layout,
  type CabinInput,
} from "../src/modules/seat_array/index.js";
import { binary_search, lower_bound, upper_bound } from "../src/shared/utils/array_utils.js";
import { TEST_AIRCRAFT } from "./helpers/fixtures.js";

const cabins: CabinInput[] = [
  { class: "first", start_row: 1, end_row: 1, columns_layout: "1-2-1" },
  { class: "business", start_row: 2, end_row: 2, columns_layout: "2-2" },
  { class: "premium_economy", start_row: 3, end_row: 4, columns_layout: "2-3-2" },
  { class: "economy", start_row: 5, end_row: 6, columns_layout: "2-4-2" },
];

describe("columns layout", () => {
  it("parses groups and measures width with aisles", () => {
    expect(parse_columns_layout("2-4-2")).toEqual([2, 4, 2]);
    expect(cabin_width("2-4-2")).toBe(10);
    expect(cabin_width("3-3")).toBe(7);
  });

  it("rejects bad layouts", () => {
    expect(() => parse_columns_layout("")).toThrow();
    expect(() => parse_columns_layout("3-x")).toThrow();
    expect(() => parse_columns_layout("3-0-3")).toThrow();
    expect(() => parse_columns_layout("6-6-6")).toThrow();
  });
});

describe("build_layout", () => {
  const grid = build_layout(TEST_AIRCRAFT, cabins);

  it("makes rows by columns cells", () => {
    expect(grid).toHaveLength(6);
    for (const row of grid) expect(row).toHaveLength(10);
  });

  it("reads a seat by index and marks aisles as not_a_seat", () => {
    const economy_row = grid[4]!;
    expect(economy_row[0]).toMatchObject({ kind: "seat", label: "5A", class: "economy", state: "available" });
    expect(economy_row[1]).toMatchObject({ kind: "seat", label: "5B" });
    expect(economy_row[2]).toMatchObject({ kind: "not_a_seat", row: 4, col: 2 });
    expect(economy_row[3]).toMatchObject({ kind: "seat", label: "5C" });
    expect(economy_row[6]).toMatchObject({ kind: "seat", label: "5F" });
    expect(economy_row[7]).toMatchObject({ kind: "not_a_seat" });
    expect(economy_row[9]).toMatchObject({ kind: "seat", label: "5H" });
  });

  it("pads narrow cabins and keeps each cell's own row and col", () => {
    const first_row = grid[0]!;
    expect(first_row.filter((cell) => cell.kind === "seat")).toHaveLength(4);
    expect(first_row[0]!.kind).toBe("not_a_seat");
    first_row.forEach((cell, col) => expect(cell).toMatchObject({ row: 0, col }));
  });

  it("flags window and aisle seats", () => {
    const row = grid[4]!;
    const seat = (col: number) => row[col] as { is_window: boolean; is_aisle: boolean };
    expect(seat(0)).toMatchObject({ is_window: true, is_aisle: false });
    expect(seat(1)).toMatchObject({ is_window: false, is_aisle: true });
    expect(seat(3)).toMatchObject({ is_window: false, is_aisle: true });
    expect(seat(4)).toMatchObject({ is_window: false, is_aisle: false });
    expect(seat(9)).toMatchObject({ is_window: true, is_aisle: false });
  });

  it("counts 38 seats", () => {
    const seats = grid.flat().filter((cell) => cell.kind === "seat");
    expect(seats).toHaveLength(38);
  });

  it("rejects cabins that leave a gap, overlap or miss rows", () => {
    expect(() =>
      build_layout(TEST_AIRCRAFT, [
        { class: "first", start_row: 1, end_row: 1, columns_layout: "1-2-1" },
        { class: "economy", start_row: 3, end_row: 6, columns_layout: "2-4-2" },
      ]),
    ).toThrow(/continuous/i);
    expect(() => build_layout(TEST_AIRCRAFT, cabins.slice(0, 3))).toThrow(/cover/i);
    expect(() => build_layout(TEST_AIRCRAFT, [])).toThrow();
  });

  it("rejects a cabin wider than the aircraft or a wrong seat total", () => {
    expect(() =>
      build_layout({ rows: 1, columns: 5, total_seats: 8 }, [
        { class: "economy", start_row: 1, end_row: 1, columns_layout: "2-4-2" },
      ]),
    ).toThrow(/columns/i);
    expect(() => build_layout({ ...TEST_AIRCRAFT, total_seats: 40 }, cabins)).toThrow(/38 seats/i);
  });
});

describe("seat labels", () => {
  it("sorts by row number then letter", () => {
    const sorted = ["10A", "2B", "2A", "1C", "10B"].sort(compare_seat_labels);
    expect(sorted).toEqual(["1C", "2A", "2B", "10A", "10B"]);
  });
});

describe("binary search helpers", () => {
  const numbers = [1, 3, 3, 3, 7, 9];
  const compare = (item: number, target: number) => item - target;

  it("finds bounds", () => {
    expect(lower_bound(numbers, 3, compare)).toBe(1);
    expect(upper_bound(numbers, 3, compare)).toBe(4);
    expect(lower_bound(numbers, 0, compare)).toBe(0);
    expect(lower_bound(numbers, 10, compare)).toBe(6);
  });

  it("finds an item or returns -1", () => {
    expect(binary_search(numbers, 7, compare)).toBe(4);
    expect(binary_search(numbers, 8, compare)).toBe(-1);
    expect(binary_search([], 1, compare)).toBe(-1);
  });
});
