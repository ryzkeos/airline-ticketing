import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "../src/app";
import { ANA, fail, mock_api, ok } from "./helpers/mock_api";

const ADMIN = { ...ANA, role: "admin", first_name: "Boss" };
const counts = { total: 0, available: 0, held: 0, booked: 0, blocked: 0 };
const cabins = [{ class: "economy", start_row: 1, end_row: 2, columns_layout: "3-3" }];
const A320 = { id: 1, model: "Airbus A320", registration: "RP-C1234", total_seats: 12, rows: 2, columns: 7, cabins, exit_rows: [], flight_count: 1 };

const seat_map = {
  flight_id: 0,
  rows: 1,
  columns: 2,
  counts_by_class: { first: counts, business: counts, premium_economy: counts, economy: counts },
  cells: [
    [
      { type: "seat", row: 0, col: 0, label: "1A", class: "economy", state: "available" },
      { type: "seat", row: 0, col: 1, label: "1B", class: "economy", state: "available" },
    ],
  ],
};
const PREVIEW = { dimensions: { rows: 2, columns: 7, total_seats: 12 }, seat_map };

beforeEach(() => {
  document.documentElement.setAttribute("data-theme", "dark");
  window.history.pushState({}, "", "/admin/aircraft");
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("aircraft page", () => {
  const base = { "GET /auth/me": () => ok(ADMIN), "POST /admin/aircraft/preview": () => ok(PREVIEW) };

  it("lists aircraft with their cabins", async () => {
    mock_api({ ...base, "GET /admin/aircraft": () => ok([A320]) });
    render(<App />);
    const table = await screen.findByRole("region", { name: "Aircraft" });
    expect(within(table).getByText("RP-C1234")).toBeInTheDocument();
    expect(within(table).getByText("Economy 3-3")).toBeInTheDocument();
  });

  it("shows an empty state", async () => {
    mock_api({ ...base, "GET /admin/aircraft": () => ok([]) });
    render(<App />);
    expect(await screen.findByRole("heading", { name: "No Aircraft Yet" })).toBeInTheDocument();
  });

  it("shows an error state with retry", async () => {
    mock_api({ ...base, "GET /admin/aircraft": () => fail(500, "internal_error", "something went wrong") });
    render(<App />);
    expect(await screen.findByRole("button", { name: "Try Again" })).toBeInTheDocument();
  });

  it("opens the seat map of an aircraft", async () => {
    mock_api({ ...base, "GET /admin/aircraft": () => ok([A320]), "GET /admin/aircraft/1": () => ok({ ...A320, ...PREVIEW }) });
    render(<App />);
    await userEvent.click(await screen.findByRole("button", { name: "View Seat Map of RP-C1234" }));
    expect(await screen.findByRole("img", { name: /seat 1A/i })).toBeInTheDocument();
  });

  it("previews the layout while adding and sends the cabins on save", async () => {
    const { calls } = mock_api({
      ...base,
      "GET /admin/aircraft": () => ok([]),
      "POST /admin/aircraft": () => ok(A320, 201),
    });
    render(<App />);
    await userEvent.click(await screen.findByRole("button", { name: "Add Aircraft" }));
    const dialog = await screen.findByRole("dialog");
    expect(await within(dialog).findByRole("img", { name: /seat 1A/i })).toBeInTheDocument();

    await userEvent.type(within(dialog).getByLabelText("Model"), "Airbus A320");
    await userEvent.type(within(dialog).getByLabelText("Registration"), "rp-c1234");
    await userEvent.click(within(dialog).getByRole("button", { name: "Save" }));

    await vi.waitFor(() => expect(calls.some((call) => call.method === "POST" && call.path === "/admin/aircraft")).toBe(true));
    const saved = calls.find((call) => call.path === "/admin/aircraft" && call.method === "POST");
    expect(saved?.body).toMatchObject({ model: "Airbus A320", cabins: [{ class: "economy", start_row: 1, end_row: 10, columns_layout: "3-3" }] });
  });

  it("asks for a model and registration before saving", async () => {
    const { calls } = mock_api({ ...base, "GET /admin/aircraft": () => ok([]) });
    render(<App />);
    await userEvent.click(await screen.findByRole("button", { name: "Add Aircraft" }));
    const dialog = await screen.findByRole("dialog");
    await userEvent.click(within(dialog).getByRole("button", { name: "Save" }));
    expect(await within(dialog).findByText("Model Is Required")).toBeInTheDocument();
    expect(calls.some((call) => call.method === "POST" && call.path === "/admin/aircraft")).toBe(false);
  });

  it("locks the layout when flights use the aircraft", async () => {
    mock_api({ ...base, "GET /admin/aircraft": () => ok([A320]) });
    render(<App />);
    await userEvent.click(await screen.findByRole("button", { name: "Edit RP-C1234" }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText(/layout is locked/i)).toBeInTheDocument();
    expect(within(dialog).getByLabelText("End Row")).toBeDisabled();
    expect(within(dialog).getByLabelText("Model")).toBeEnabled();
  });
});
