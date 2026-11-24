import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { SeatLegend, SeatMap } from "../src/components/seat_map/seat_map";
import type { SeatMapData } from "../src/types/seat_types";

const counts = { total: 0, available: 0, held: 0, booked: 0, blocked: 0 };

const MAP: SeatMapData = {
  flight_id: 0,
  rows: 1,
  columns: 4,
  counts_by_class: { first: counts, business: counts, premium_economy: counts, economy: counts },
  cells: [
    [
      { type: "seat", row: 0, col: 0, label: "1A", class: "economy", state: "available", is_window: true },
      { type: "seat", row: 0, col: 1, label: "1B", class: "economy", state: "booked" },
      { type: "not_a_seat", row: 0, col: 2 },
      { type: "seat", row: 0, col: 3, label: "1C", class: "economy", state: "blocked", is_aisle: true },
    ],
  ],
};

describe("seat map", () => {
  it("describes every seat state in words, not by color", () => {
    render(<SeatMap map={MAP} />);
    expect(screen.getByRole("img", { name: /seat 1A, economy, window, available/i })).toBeInTheDocument();
    expect(screen.getByRole("img", { name: /seat 1B, economy, booked/i })).toBeInTheDocument();
    expect(screen.getByRole("img", { name: /seat 1C, economy, aisle, blocked/i })).toBeInTheDocument();
  });

  it("makes only available seats pickable when a handler is given", async () => {
    const on_seat_select = vi.fn();
    render(<SeatMap map={MAP} on_seat_select={on_seat_select} />);
    expect(screen.getAllByRole("button")).toHaveLength(1);
    await userEvent.click(screen.getByRole("button", { name: /seat 1A/i }));
    expect(on_seat_select).toHaveBeenCalledWith(expect.objectContaining({ label: "1A" }));
  });

  it("shows a legend", () => {
    render(<SeatLegend />);
    expect(screen.getByText("Booked")).toBeInTheDocument();
  });
});
