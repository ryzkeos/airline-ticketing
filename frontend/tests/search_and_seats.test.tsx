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
  origin: { id: 1, code: "MNL", city: "Manila", timezone: "Asia/Manila" }, destination: { id: 2, code: "CEB", city: "Cebu", timezone: "Asia/Manila" },
  offers: [{ class: "economy", base_price: 300000, available: 3, is_refundable: false }],
  seats_left: { first: 0, business: 0, premium_economy: 0, economy: 3 },
};
const SEARCH_PATH = "GET /flights/search?passengers=1&sort=departure&flex=0&origin=MNL&destination=CEB&date=2099-03-01";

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

const LIST_PATH = "GET /flights/search?passengers=1&sort=departure&flex=0";

describe("flight list home", () => {
  it("lists every open flight in one row, with times in the airport time zone", async () => {
    window.history.pushState({}, "", "/");
    mock_api({ ...base, [LIST_PATH]: () => ok([FLIGHT]) });
    render(<App />);
    const row = await screen.findByRole("listitem", { name: "Flight PR101" });
    expect(within(row).getByText("09:00")).toBeInTheDocument();
    expect(within(row).getByText(/1h 30m/i)).toBeInTheDocument();
    expect(within(row).getByText(/only 3 left/i)).toBeInTheDocument();
    expect(within(row).getByText(/not refundable/i)).toBeInTheDocument();
    expect(screen.queryByRole("form", { name: "Flight Filters" })).not.toBeInTheDocument();
  });

  it("searches by text from the search box", async () => {
    window.history.pushState({}, "", "/");
    const { calls } = mock_api({ ...base, [LIST_PATH]: () => ok([FLIGHT]), "GET /flights/search?passengers=1&sort=departure&flex=0&q=cebu": () => ok([]) });
    render(<App />);
    await screen.findByRole("listitem", { name: "Flight PR101" });
    await userEvent.type(screen.getByRole("searchbox", { name: "Search Flights" }), "cebu");
    await userEvent.click(screen.getByRole("button", { name: "Search" }));
    expect(await screen.findByRole("heading", { name: "No Flights Found" })).toBeInTheDocument();
    expect(calls.some((call) => call.path.includes("q=cebu"))).toBe(true);
  });

  it("opens the filters from the filter button and keeps old search links working", async () => {
    window.history.pushState({}, "", "/search?origin=MNL&destination=CEB&date=2099-03-01");
    mock_api({ ...base, [SEARCH_PATH]: () => ok([FLIGHT]) });
    render(<App />);
    expect(await screen.findByRole("listitem", { name: "Flight PR101" })).toBeInTheDocument();
    expect(window.location.pathname).toBe("/");
    const toggle = screen.getByRole("button", { name: "Filters" });
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    await userEvent.click(toggle);
    expect(screen.queryByRole("form", { name: "Flight Filters" })).not.toBeInTheDocument();
  });

  it("shows empty and error states", async () => {
    window.history.pushState({}, "", "/");
    mock_api({ ...base, [LIST_PATH]: () => ok([]) });
    const { unmount } = render(<App />);
    expect(await screen.findByRole("heading", { name: "No Flights Found" })).toBeInTheDocument();
    unmount();
    mock_api({ ...base, [LIST_PATH]: () => fail(500, "internal_error", "x") });
    render(<App />);
    expect(await screen.findByRole("button", { name: "Try Again" })).toBeInTheDocument();
  });

  it("checks round trip filters before searching", async () => {
    window.history.pushState({}, "", "/");
    const { calls } = mock_api({ ...base, [LIST_PATH]: () => ok([FLIGHT]) });
    render(<App />);
    await userEvent.click(await screen.findByRole("button", { name: "Filters" }));
    const form = await screen.findByRole("form", { name: "Flight Filters" });
    await userEvent.selectOptions(within(form).getByLabelText("Trip"), "round_trip");
    await userEvent.click(within(form).getByRole("button", { name: "Apply Filters" }));
    expect(await screen.findByText(/choose where you fly from and to/i)).toBeInTheDocument();
    expect(calls.filter((call) => call.path.startsWith("/flights/search"))).toHaveLength(1);
  });

  it("does not allow more infants than adults", async () => {
    window.history.pushState({}, "", "/");
    mock_api({ ...base, [LIST_PATH]: () => ok([FLIGHT]) });
    render(<App />);
    await userEvent.click(await screen.findByRole("button", { name: "Filters" }));
    const form = await screen.findByRole("form", { name: "Flight Filters" });
    await userEvent.selectOptions(within(form).getByLabelText("Infants (Under 2)"), "2");
    await userEvent.click(within(form).getByRole("button", { name: "Apply Filters" }));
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
    const row = (await mine.findByText("Seat 1A")).closest("li");
    expect(row).toHaveTextContent(/economy/i);
    expect(row).toHaveTextContent(/3,200\.00/i);
    await vi.waitFor(() => expect(next).toBeEnabled());
  });

  it("lets the traveller pick two seats and adds a passenger for each", async () => {
    window.history.pushState({}, "", "/search?origin=MNL&destination=CEB&date=2099-03-01");
    const view = seats_view();
    mock_api({
      ...base,
      [SEARCH_PATH]: () => ok([FLIGHT]),
      "GET /flights/5": () => ok(public_flight),
      "GET /flights/5/seats": () => ok(view),
      "POST /flights/5/seats/hold": (body) => ok({ held: (body!.seats as string[]).map((label) => ({ label, class: "economy", fee: 0, hold_expires_at: new Date(Date.now() + 600_000).toISOString() })) }),
      "POST /bookings/quote": () => ok({ lines: [], fares: 0, seat_fees: 0, subtotal: 0, charges: [], taxes: 0, fees: 0, discount: 0, total: 0, promo_code: null }),
    });
    render(<App />);
    await userEvent.click(await screen.findByRole("button", { name: "Choose Flight PR101" }));
    await userEvent.click(await screen.findByRole("button", { name: /seat 1A/i }));
    await screen.findByText("Seat 1A");
    await userEvent.click(await screen.findByRole("button", { name: /seat 1B/i }));
    expect(await screen.findByText("Seat 1B")).toBeInTheDocument();
    const next = screen.getByRole("button", { name: /continue to passenger details/i });
    await vi.waitFor(() => expect(next).toBeEnabled());
    await userEvent.click(next);
    expect(await screen.findByRole("region", { name: "Passenger 1" })).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Passenger 2" })).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Passenger 3" })).not.toBeInTheDocument();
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
