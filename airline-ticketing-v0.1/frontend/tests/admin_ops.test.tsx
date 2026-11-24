import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "../src/app";
import { ANA, fail, mock_api, ok } from "./helpers/mock_api";

const ADMIN = { ...ANA, role: "admin", first_name: "Boss" };
const base = { "GET /auth/me": () => ok(ADMIN) };
const seat = (label: string, name?: string) => ({ type: "seat", row: 0, col: 0, label, class: "economy", state: name ? "booked" : "available", passenger_name: name });

beforeEach(() => {
  document.documentElement.setAttribute("data-theme", "dark");
});
afterEach(() => vi.unstubAllGlobals());

const DASH = {
  revenue: { paid: 500000, refunded: 100000, net: 400000 }, tickets_sold: 3, customers: 2, upcoming_flights: 1,
  bookings_by_status: { confirmed: 1 }, flights_by_status: { scheduled: 1 },
  occupancy: [{ id: 7, flight_number: "PR101", departure_at: "2099-03-01T01:00:00.000Z", status: "scheduled", origin_code: "MNL", destination_code: "CEB", total_seats: 12, booked_seats: 3, held_seats: 1 }],
  top_routes: [{ origin_code: "MNL", destination_code: "CEB", tickets: 3 }],
  recent_bookings: [{ id: 1, pnr: "ABC123", contact_name: "Ana Cruz", total: 500000, status: "confirmed", created_at: "2099-01-01T00:00:00.000Z" }],
};

describe("admin operations", () => {
  it("opens the dashboard first and shows money and flights", async () => {
    window.history.pushState({}, "", "/admin");
    mock_api({ ...base, "GET /admin/dashboard": () => ok(DASH) });
    render(<App />);
    expect(await screen.findByRole("heading", { name: "Dashboard" })).toBeInTheDocument();
    expect(await screen.findByText("Net Revenue")).toBeInTheDocument();
    const table = screen.getByRole("region", { name: "Flight Seat Use" });
    expect(within(table).getByText("PR101")).toBeInTheDocument();
    expect(screen.getByText(/ABC123/i)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Export Bookings" })).toHaveAttribute("href", "/api/admin/export/bookings.csv");
  });

  it("shows an error with retry when the dashboard fails", async () => {
    window.history.pushState({}, "", "/admin/dashboard");
    mock_api({ ...base, "GET /admin/dashboard": () => fail(500, "internal_error", "boom") });
    render(<App />);
    expect(await screen.findByRole("button", { name: "Try Again" })).toBeInTheDocument();
  });

  it("lists flight tickets, filters, and blocks seats", async () => {
    window.history.pushState({}, "", "/admin/flights/7/tickets");
    const manifest = {
      flight: { id: 7, flight_number: "PR101", airline: "Test Air", status: "scheduled", departure_at: "2099-03-01T01:00:00.000Z", arrival_at: "2099-03-01T02:30:00.000Z", origin_code: "MNL", destination_code: "CEB" },
      tickets: [{ id: 1, ticket_number: "T-1", seat_label: "2A", class: "economy", status: "booked", baggage_kg: 20, boarding_group: null, passenger_type: "adult", first_name: "Juan", last_name: "Dela Cruz", meal_preference: null, special_assistance: null, booking_id: 1, pnr: "ABC123", contact_email: "j@example.com" }],
      seat_map: { flight_id: 7, rows: 1, columns: 2, cells: [[seat("2A", "Juan Dela Cruz"), seat("2B")]], counts_by_class: {} },
      passenger_names: { "2A": "Juan Dela Cruz" }, seats_by_class: {},
    };
    const { calls } = mock_api({
      ...base,
      "GET /admin/flights/7/manifest": () => ok(manifest),
      "GET /admin/flights/7/manifest?status=checked_in": () => ok({ ...manifest, tickets: [] }),
      "POST /admin/flights/7/seats/block": () => ok({ blocked: ["2B"] }),
    });
    render(<App />);
    const table = await screen.findByRole("region", { name: "Tickets" });
    expect(within(table).getByText("Juan Dela Cruz")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Export CSV" })).toHaveAttribute("href", "/api/admin/flights/7/manifest.csv");

    const user = userEvent.setup();
    await user.type(screen.getByLabelText("Seats"), "2b");
    await user.click(screen.getByRole("button", { name: "Block" }));
    expect(await screen.findByText("Seats Blocked")).toBeInTheDocument();
    expect(calls.find((c) => c.method === "POST")?.body).toEqual({ seats: ["2B"] });

    await user.selectOptions(screen.getByLabelText("Ticket Status"), "checked_in");
    expect(await screen.findByText("No Tickets")).toBeInTheDocument();
  });

  it("searches customers and opens one", async () => {
    window.history.pushState({}, "", "/admin/customers");
    const row = { id: 5, first_name: "Ben", last_name: "Santos", email: "ben@example.com", phone: "123", created_at: "2099-01-01T00:00:00.000Z", booking_count: 1, net_spent: 250000 };
    mock_api({
      ...base,
      "GET /admin/customers?page=1&page_size=15": () => ({ body: { data: [row], meta: { page: 1, page_size: 15, total: 1 } } }),
      "GET /admin/customers/5": () => ok({ ...row, address: "Manila", bookings: [{ id: 1, pnr: "XYZ789", trip_type: "one_way", total: 250000, status: "confirmed", created_at: "2099-01-01T00:00:00.000Z" }] }),
    });
    render(<App />);
    const table = await screen.findByRole("region", { name: "Customers" });
    expect(within(table).getByText("ben@example.com")).toBeInTheDocument();
    await userEvent.setup().click(screen.getByRole("button", { name: "View Ben Santos" }));
    expect(await screen.findByText(/XYZ789/i)).toBeInTheDocument();
  });

  it("finds tickets only after two characters", async () => {
    window.history.pushState({}, "", "/admin/tickets");
    const hit = { id: 1, ticket_number: "T-1", status: "booked", seat_label: "2A", class: "economy", flight_number: "PR101", departure_at: "2099-03-01T01:00:00.000Z", booking_id: 1, pnr: "ABC123", passenger_name: "Juan Dela Cruz" };
    mock_api({ ...base, "GET /admin/tickets?q=ABC": () => ok([hit]) });
    render(<App />);
    expect(await screen.findByText("Search for a Ticket")).toBeInTheDocument();
    await userEvent.setup().type(screen.getByLabelText("Ticket Number, PNR or Passenger Name"), "ABC");
    const table = await screen.findByRole("region", { name: "Ticket Results" });
    expect(within(table).getByText("Juan Dela Cruz")).toBeInTheDocument();
  });
});
