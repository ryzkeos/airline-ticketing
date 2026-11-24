import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "../src/app";
import { ANA, fail, mock_api, ok } from "./helpers/mock_api";

const MNL = { id: 1, code: "MNL", name: "Ninoy Aquino", city: "Manila", country: "Philippines", timezone: "Asia/Manila" };
const CEB = { id: 2, code: "CEB", name: "Mactan Cebu", city: "Cebu", country: "Philippines", timezone: "Asia/Manila" };
const counts = { total: 0, available: 0, held: 0, booked: 0, blocked: 0 };

const FLIGHT = {
  id: 5, flight_number: "PR101", airline: "Test Air", departure_at: "2099-03-01T01:00:00.000Z", arrival_at: "2099-03-01T02:30:00.000Z",
  duration_min: 90, status: "scheduled", from_price: 300000,
  origin: { id: 1, code: "MNL", timezone: "Asia/Manila" }, destination: { id: 2, code: "CEB", timezone: "Asia/Manila" },
  offers: [{ class: "economy", base_price: 300000, available: 3, is_refundable: false }],
  seats_left: { first: 0, business: 0, premium_economy: 0, economy: 3 },
};
const SEARCH_PATH = "GET /flights/search?origin=MNL&destination=CEB&date=2099-03-01&passengers=1&sort=departure&flex=0";

function seats_view(overrides: object = {}) {
  return {
    seat_map: {
      flight_id: 5, rows: 1, columns: 3,
      counts_by_class: { first: counts, business: counts, premium_economy: counts, economy: counts },
      cells: [[
        { type: "seat", row: 0, col: 0, label: "1A", class: "economy", state: "available", is_window: true },
        { type: "seat", row: 0, col: 1, label: "1B", class: "economy", state: "available" },
        { type: "seat", row: 0, col: 2, label: "1C", class: "economy", state: "booked" },
      ]],
    },
    seat_fees: { "1A": 20000, "1B": 0, "1C": 0 }, base_prices: { economy: 300000 }, my_holds: [], hold_minutes: 10,
    ...overrides,
  };
}
const public_flight = { ...FLIGHT, origin: MNL, destination: CEB };

beforeEach(() => document.documentElement.setAttribute("data-theme", "dark"));
afterEach(() => vi.unstubAllGlobals());

const base = { "GET /auth/me": () => ok(ANA), "GET /airports": () => ok([MNL, CEB]) };

describe("search page", () => {
  it("shows results from the address, with times in the airport time zone", async () => {
    window.history.pushState({}, "", "/search?origin=MNL&destination=CEB&date=2099-03-01");
    mock_api({ ...base, [SEARCH_PATH]: () => ok([FLIGHT]) });
    render(<App />);
    const card = await screen.findByRole("article", { name: "Flight PR101" });
    expect(within(card).getByText("09:00")).toBeInTheDocument();
    expect(within(card).getByText(/1h 30m/i)).toBeInTheDocument();
    expect(within(card).getByText(/only 3 left/i)).toBeInTheDocument();
    expect(within(card).getByText(/not refundable/i)).toBeInTheDocument();
  });

  it("shows empty and error states", async () => {
    window.history.pushState({}, "", "/search?origin=MNL&destination=CEB&date=2099-03-01");
    mock_api({ ...base, [SEARCH_PATH]: () => ok([]) });
    const { unmount } = render(<App />);
    expect(await screen.findByRole("heading", { name: "No Flights Found" })).toBeInTheDocument();
    unmount();
    mock_api({ ...base, [SEARCH_PATH]: () => fail(500, "internal_error", "x") });
    render(<App />);
    expect(await screen.findByRole("button", { name: "Try Again" })).toBeInTheDocument();
  });

  it("checks the form before searching", async () => {
    window.history.pushState({}, "", "/search");
    const { calls } = mock_api(base);
    render(<App />);
    await userEvent.click(await screen.findByRole("button", { name: "Search" }));
    expect(await screen.findByText(/choose where you fly from and to/i)).toBeInTheDocument();
    expect(calls.some((call) => call.path.startsWith("/flights/search"))).toBe(false);
  });

  it("does not allow more infants than adults", async () => {
    window.history.pushState({}, "", "/search");
    mock_api(base);
    render(<App />);
    const form = await screen.findByRole("form", { name: "Flight Search" });
    await userEvent.selectOptions(await within(form).findByLabelText("From"), "MNL");
    await userEvent.selectOptions(within(form).getByLabelText("to"), "CEB");
    await userEvent.type(within(form).getByLabelText("Departure Date"), "2099-03-01");
    await userEvent.selectOptions(within(form).getByLabelText("Infants (Under 2)"), "2");
    await userEvent.click(within(form).getByRole("button", { name: "Search" }));
    expect(await screen.findByText(/infants cannot be more than adults/i)).toBeInTheDocument();
  });
});

describe("seat selection", () => {
  it("asks for a search first when there is no trip", async () => {
    window.history.pushState({}, "", "/flights/5/seats?leg=0");
    mock_api({ ...base, "GET /flights/5": () => ok(public_flight), "GET /flights/5/seats": () => ok(seats_view()) });
    render(<App />);
    expect(await screen.findByRole("heading", { name: "Start With a Search" })).toBeInTheDocument();
  });

  it("holds a seat after choosing a flight, and enables continue when every seat is picked", async () => {
    window.history.pushState({}, "", "/search?origin=MNL&destination=CEB&date=2099-03-01");
    const { calls } = mock_api({
      ...base,
      [SEARCH_PATH]: () => ok([FLIGHT]),
      "GET /flights/5": () => ok(public_flight),
      "GET /flights/5/seats": () => ok(seats_view()),
      "POST /flights/5/seats/hold": (body) => ok({ held: (body!.seats as string[]).map((label) => ({ label, class: "economy", fee: 20000, hold_expires_at: new Date(Date.now() + 600_000).toISOString() })) }),
    });
    render(<App />);
    await userEvent.click(await screen.findByRole("button", { name: "Choose Flight PR101" }));
    expect(await screen.findByRole("heading", { name: "Choose Your Seats" })).toBeInTheDocument();
    const next = await screen.findByRole("button", { name: /continue to passenger details/i });
    expect(next).toBeDisabled();

    await userEvent.click(await screen.findByRole("button", { name: /seat 1A/i }));
    await vi.waitFor(() => expect(calls.some((call) => call.path === "/flights/5/seats/hold")).toBe(true));
    expect(calls.find((call) => call.path === "/flights/5/seats/hold")!.body).toEqual({ seats: ["1A"] });
    expect(await screen.findByRole("timer")).toHaveTextContent(/seats held for \d+:\d\d/i);
    const mine = within(screen.getByRole("region", { name: "Your Seats" }));
    expect(await mine.findByText(/seat 1A, economy/i)).toHaveTextContent(/3,200\.00/i);
    await vi.waitFor(() => expect(next).toBeEnabled());
  });

  it("shows the server message when a seat was just taken", async () => {
    window.history.pushState({}, "", "/search?origin=MNL&destination=CEB&date=2099-03-01");
    mock_api({
      ...base,
      [SEARCH_PATH]: () => ok([FLIGHT]),
      "GET /flights/5": () => ok(public_flight),
      "GET /flights/5/seats": () => ok(seats_view()),
      "POST /flights/5/seats/hold": () => fail(409, "seat_unavailable", "seat 1A is not available"),
    });
    render(<App />);
    await userEvent.click(await screen.findByRole("button", { name: "Choose Flight PR101" }));
    await userEvent.click(await screen.findByRole("button", { name: /seat 1A/i }));
    expect(await screen.findByText("seat 1A is not available")).toBeInTheDocument();
    expect(screen.getByText("No Seats Picked Yet.")).toBeInTheDocument();
  });
});
