import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "../src/app";
import { ANA, fail, mock_api, ok } from "./helpers/mock_api";

const MNL = { id: 1, code: "MNL", name: "Ninoy Aquino", city: "Manila", country: "Philippines", timezone: "Asia/Manila" };
const CEB = { id: 2, code: "CEB", name: "Mactan Cebu", city: "Cebu", country: "Philippines", timezone: "Asia/Manila" };
const counts = { total: 0, available: 0, held: 0, booked: 0, blocked: 0 };
const FLIGHT = {
  id: 5, flight_number: "PR101", airline: "Test Air", departure_at: "2099-03-01T01:00:00.000Z", arrival_at: "2099-03-01T02:30:00.000Z", duration_min: 90, status: "scheduled", from_price: 300000,
  origin: { id: 1, code: "MNL", city: "Manila", timezone: "Asia/Manila" }, destination: { id: 2, code: "CEB", city: "Cebu", timezone: "Asia/Manila" },
  offers: [{ class: "economy", base_price: 300000, available: 30, is_refundable: false }], seats_left: { first: 0, business: 0, premium_economy: 0, economy: 30 },
};
const SEATS = {
  seat_map: { flight_id: 5, rows: 1, columns: 2, counts_by_class: { first: counts, business: counts, premium_economy: counts, economy: counts },
    cells: [[{ type: "seat", row: 0, col: 0, label: "1A", class: "economy", state: "available" }, { type: "seat", row: 0, col: 1, label: "1B", class: "economy", state: "available" }]] },
  seat_fees: { "1A": 0, "1B": 0 }, base_prices: { economy: 300000 }, my_holds: [], hold_minutes: 10,
};
const QUOTE = {
  lines: [{ passenger_type: "adult", flight_id: 5, class: "economy", base_price: 300000, seat_fee: 0, fare: 300000 }],
  fares: 300000, seat_fees: 0, subtotal: 300000, charges: [{ name: "VAT", category: "tax", amount: 36000 }], taxes: 36000, fees: 0, discount: 0, total: 336000, promo_code: null,
};
const TICKET = {
  id: 1, ticket_number: "TK12345678901", passenger_id: 1, flight_id: 5, seat_label: "1A", class: "economy", fare: 300000, seat_fee: 0, baggage_kg: 20, boarding_group: "D", status: "booked",
  qr_code_data: "AT1|ABC234|TK12345678901|PR101|1A", issued_at: "2099-01-01T00:00:00.000Z", checked_in_at: null, flight_number: "PR101", airline: "Test Air",
  departure_at: "2099-03-01T01:00:00.000Z", arrival_at: "2099-03-01T02:30:00.000Z", boarding_at: "2099-03-01T00:20:00.000Z", checkin_open_at: "", checkin_close_at: "", terminal: "3", gate: "B7",
  flight_status: "scheduled", delay_minutes: 0, origin_code: "MNL", origin_city: "Manila", origin_timezone: "Asia/Manila", destination_code: "CEB", destination_city: "Cebu", destination_timezone: "Asia/Manila",
};
const BOOKING = {
  id: 9, pnr: "ABC234", trip_type: "one_way", contact_name: "Ana Cruz", contact_email: "ana@example.com", contact_phone: "+63 917 123 4567", contact_address: "12 Rizal St",
  subtotal: 300000, taxes: 36000, fees: 0, discount: 0, promo_code: null, total: 336000, status: "confirmed", created_at: "2099-01-01T00:00:00.000Z",
  passengers: [{ id: 1, passenger_type: "adult", title: "ms", first_name: "Ana", last_name: "Cruz", linked_adult_id: null }], tickets: [TICKET],
  payments: [{ id: 1, method: "card ending 4242", amount: 336000, status: "paid", reference: "SIM-ABCDE12345", created_at: "2099-01-01T00:00:00.000Z" }], legs: [{ leg_index: 0, flight_id: 5, seats: ["1A"] }],
};
const SEARCH_PATH = "GET /flights/search?passengers=1&sort=departure&flex=0&origin=MNL&destination=CEB&date=2099-03-01";

beforeEach(() => document.documentElement.setAttribute("data-theme", "dark"));
afterEach(() => vi.unstubAllGlobals());

const base = {
  "GET /auth/me": () => ok(ANA),
  "GET /airports": () => ok([MNL, CEB]),
  [SEARCH_PATH]: () => ok([FLIGHT]),
  "GET /flights/5": () => ok({ ...FLIGHT, origin: MNL, destination: CEB }),
  "GET /flights/5/seats": () => ok(SEATS),
  "POST /flights/5/seats/hold": (body: Record<string, unknown> | undefined) =>
    ok({ held: (body!.seats as string[]).map((label) => ({ label, class: "economy", fee: 0, hold_expires_at: new Date(Date.now() + 600_000).toISOString() })) }),
  "POST /bookings/quote": () => ok(QUOTE),
  "GET /bookings/9": () => ok(BOOKING),
};

/** search, choose, pick seat 1A and continue to the booking page. */
async function reach_booking_page() {
  window.history.pushState({}, "", "/search?origin=MNL&destination=CEB&date=2099-03-01");
  render(<App />);
  await userEvent.click(await screen.findByRole("button", { name: "Choose Flight PR101" }));
  await userEvent.click(await screen.findByRole("button", { name: /seat 1A/i }));
  const next = await screen.findByRole("button", { name: /continue to passenger details/i });
  await vi.waitFor(() => expect(next).toBeEnabled());
  await userEvent.click(next);
  return screen.findByRole("form", { name: "Booking" });
}

async function fill_passenger(form: HTMLElement) {
  const q = within(form);
  await userEvent.selectOptions(q.getByLabelText("Title"), "ms");
  await userEvent.type(q.getByLabelText("Date of Birth"), "1990-05-05");
  await userEvent.selectOptions(q.getByLabelText("Gender"), "Female");
  await userEvent.type(q.getByLabelText("Nationality"), "Filipino");
  await userEvent.type(q.getByLabelText("ID Number"), "P1234567");
  await userEvent.type(q.getByLabelText("ID Expiry"), "2100-01-01");
  await userEvent.type(q.getByLabelText("Issuing Country"), "Philippines");
  await userEvent.type(q.getByLabelText("Emergency Contact Name"), "Maria Cruz");
  await userEvent.type(q.getByLabelText("Emergency Contact Phone"), "+63 917 765 4321");
  await userEvent.type(q.getByLabelText("Name on Card"), "Ana Cruz");
  await userEvent.type(q.getByLabelText("Card Number"), "4242424242424242");
  await userEvent.type(q.getByLabelText("Expiry (MM/YY)"), "12/99");
  await userEvent.type(q.getByLabelText("CVV"), "123");
}

describe("booking page", () => {
  it("asks for a search first when there is no trip", async () => {
    window.history.pushState({}, "", "/booking");
    mock_api(base);
    render(<App />);
    expect(await screen.findByRole("heading", { name: "No Trip to Book" })).toBeInTheDocument();
  });

  it("shows the price breakdown and prefills the first passenger from the profile", async () => {
    mock_api(base);
    const form = await reach_booking_page();
    const price = await within(form).findByLabelText("Price Summary");
    expect(within(price).getByText(/VAT \(tax\)/i)).toBeInTheDocument();
    expect(within(price).getByText("Total").nextSibling).toHaveTextContent(/3,360\.00/i);
    expect(within(form).getByLabelText("First Name")).toHaveValue("Ana");
  });

  it("points at empty required fields without calling the server", async () => {
    const { calls } = mock_api(base);
    const form = await reach_booking_page();
    await within(form).findByLabelText("Price Summary");
    await userEvent.click(within(form).getByRole("button", { name: "Pay Now" }));
    expect(await within(form).findByText("Date of Birth Is Required")).toBeInTheDocument();
    expect(within(form).getByText("Card Number Is Required")).toBeInTheDocument();
    expect(calls.some((call) => call.method === "POST" && call.path === "/bookings")).toBe(false);
  });

  it("books, then shows the ticket with a qr code", async () => {
    const { calls } = mock_api({ ...base, "POST /bookings": () => ok(BOOKING, 201) });
    const form = await reach_booking_page();
    await within(form).findByLabelText("Price Summary");
    await fill_passenger(form);
    await userEvent.click(within(form).getByRole("button", { name: "Pay Now" }));
    expect(await screen.findByRole("heading", { name: "Booking ABC234" })).toBeInTheDocument();
    const sent = calls.find((call) => call.method === "POST" && call.path === "/bookings")!.body as { legs: unknown; passengers: { passenger_type: string }[]; payment: { method: string } };
    expect(sent.legs).toEqual([{ flight_id: 5, seats: ["1A"] }]);
    expect(sent.passengers[0]!.passenger_type).toBe("adult");
    expect(sent.payment.method).toBe("card");
    expect(await screen.findByRole("img", { name: "QR Code for Ticket TK12345678901" })).toBeInTheDocument();
    expect(screen.getByText("TK12345678901")).toBeInTheDocument();
  });

  it("keeps the form after a declined card and retries on the same booking", async () => {
    const { calls } = mock_api({
      ...base,
      "POST /bookings": () => fail(402, "payment_failed", "the card was declined", { booking_id: 9, pnr: "ABC234" }),
      "POST /bookings/9/pay": () => ok(BOOKING),
    });
    const form = await reach_booking_page();
    await within(form).findByLabelText("Price Summary");
    await fill_passenger(form);
    await userEvent.click(within(form).getByRole("button", { name: "Pay Now" }));
    expect(await within(form).findByText("the card was declined")).toBeInTheDocument();
    expect(within(form).getByLabelText("ID Number")).toHaveValue("P1234567");
    await userEvent.click(within(form).getByRole("button", { name: "Pay Now" }));
    expect(await screen.findByRole("heading", { name: "Booking ABC234" })).toBeInTheDocument();
    expect(calls.filter((call) => call.path === "/bookings")).toHaveLength(1);
    expect(calls.some((call) => call.path === "/bookings/9/pay")).toBe(true);
  });
});

describe("my bookings", () => {
  const row = { id: 9, pnr: "ABC234", trip_type: "one_way", total: 336000, status: "confirmed", created_at: "2099-01-01T00:00:00.000Z", passenger_count: 1, can_cancel: true, legs: [{ flight_number: "PR101", origin: "MNL", destination: "CEB", departure_at: "2099-03-01T01:00:00.000Z" }] };

  it("lists bookings with a link to each", async () => {
    window.history.pushState({}, "", "/bookings");
    mock_api({ ...base, "GET /bookings": () => ok([row]) });
    render(<App />);
    expect(await screen.findByRole("link", { name: "Open Booking ABC234" })).toHaveAttribute("href", "/bookings/9");
    expect(screen.getByText("MNL to CEB")).toBeInTheDocument();
  });

  it("has view and cancel actions, with cancel off when it cannot be used", async () => {
    window.history.pushState({}, "", "/bookings");
    mock_api({ ...base, "GET /bookings": () => ok([row, { ...row, id: 10, pnr: "XYZ789", can_cancel: false }]) });
    render(<App />);
    expect(await screen.findByRole("button", { name: "View Booking ABC234" })).toBeEnabled();
    // action buttons are icons, and a column of short values is centered
    const actions = screen.getByRole("columnheader", { name: "Actions" });
    expect(actions).toHaveAttribute("data-align", "center");
    expect(screen.getByRole("button", { name: "View Booking ABC234" }).textContent).toBe("");
    expect(screen.getByRole("button", { name: "Cancel Booking ABC234" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Cancel Booking XYZ789" })).toBeDisabled();
  });

  it("shows empty and error states", async () => {
    window.history.pushState({}, "", "/bookings");
    mock_api({ ...base, "GET /bookings": () => ok([]) });
    const { unmount } = render(<App />);
    expect(await screen.findByRole("heading", { name: "No Bookings Yet" })).toBeInTheDocument();
    unmount();
    mock_api({ ...base, "GET /bookings": () => fail(500, "internal_error", "x") });
    render(<App />);
    expect(await screen.findByRole("button", { name: "Try Again" })).toBeInTheDocument();
  });
});
