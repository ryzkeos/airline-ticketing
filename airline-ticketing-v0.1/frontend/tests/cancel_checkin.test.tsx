import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "../src/app";
import { ANA, fail, mock_api, ok } from "./helpers/mock_api";

const hours = (n: number) => new Date(Date.now() + n * 3_600_000).toISOString();

function ticket(overrides: object = {}) {
  return {
    id: 1, ticket_number: "TK12345678901", passenger_id: 1, flight_id: 5, seat_label: "1A", class: "economy", fare: 300000, seat_fee: 0, baggage_kg: 20, boarding_group: "D", status: "booked",
    qr_code_data: "AT1|ABC234|TK12345678901|PR101|1A", issued_at: hours(-24), checked_in_at: null, flight_number: "PR101", airline: "Test Air",
    departure_at: hours(20), arrival_at: hours(21.5), boarding_at: hours(19), checkin_open_at: hours(-1), checkin_close_at: hours(18), terminal: "3", gate: "B7",
    flight_status: "scheduled", delay_minutes: 0, origin_code: "MNL", origin_city: "Manila", origin_timezone: "Asia/Manila", destination_code: "CEB", destination_city: "Cebu", destination_timezone: "Asia/Manila",
    ...overrides,
  };
}
function booking(tickets: object[], overrides: object = {}) {
  return {
    id: 9, pnr: "ABC234", trip_type: "one_way", contact_name: "Ana Cruz", contact_email: "a@b.c", contact_phone: "1", contact_address: "x", subtotal: 300000, taxes: 36000, fees: 0,
    discount: 0, promo_code: null, total: 336000, status: "confirmed", created_at: hours(-24),
    passengers: [{ id: 1, passenger_type: "adult", title: "ms", first_name: "Ana", last_name: "Cruz", linked_adult_id: null }], tickets,
    payments: [{ id: 1, method: "card ending 4242", amount: 336000, status: "paid", reference: "SIM-1", created_at: hours(-24) }], legs: [], ...overrides,
  };
}

beforeEach(() => {
  document.documentElement.setAttribute("data-theme", "dark");
  window.history.pushState({}, "", "/bookings/9");
});
afterEach(() => vi.unstubAllGlobals());
const auth = { "GET /auth/me": () => ok(ANA) };

describe("check in", () => {
  it("checks in when the window is open and shows the boarding pass", async () => {
    mock_api({
      ...auth,
      "GET /bookings/9": () => ok(booking([ticket()])),
      "POST /bookings/9/check_in": () => ok(booking([ticket({ status: "checked_in", checked_in_at: hours(0) })])),
    });
    render(<App />);
    await userEvent.click(await screen.findByRole("button", { name: "Check In for PR101" }));
    expect(await screen.findByText("Boarding Pass Ready")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Check In for PR101" })).not.toBeInTheDocument();
  });

  it("is disabled before the window opens", async () => {
    mock_api({ ...auth, "GET /bookings/9": () => ok(booking([ticket({ checkin_open_at: hours(5) })])) });
    render(<App />);
    expect(await screen.findByRole("button", { name: "Check In for PR101" })).toBeDisabled();
  });

  it("shows delays and cancellations on the ticket", async () => {
    mock_api({ ...auth, "GET /bookings/9": () => ok(booking([ticket({ flight_status: "delayed", delay_minutes: 45 })])) });
    render(<App />);
    expect(await screen.findByText("Flight Delayed by 45 Minutes")).toBeInTheDocument();
  });
});

describe("cancel", () => {
  it("shows the refund first, then cancels on confirm", async () => {
    const after = booking([ticket({ status: "refunded" })], { status: "refunded" });
    const { calls } = mock_api({
      ...auth,
      "GET /bookings/9": () => ok(booking([ticket()])),
      "POST /bookings/9/cancel_preview": () =>
        ok({ total: 110000, lines: [{ ticket_id: 1, ticket_number: "TK12345678901", passenger_name: "Ana Cruz", flight_number: "PR101", refund: 110000, rule: "refundable", fare_refund: 210000, taxes_refund: 0, fee_charged: 100000 }] }),
      "POST /bookings/9/cancel": () => ok({ total: 110000, lines: [], booking_status: "refunded", booking: after }),
    });
    render(<App />);
    await userEvent.click(await screen.findByRole("button", { name: "Cancel Tickets" }));
    const dialog = await screen.findByRole("dialog");
    const preview = await within(dialog).findByRole("region", { name: "Refund Preview" });
    expect(within(preview).getAllByText(/1,100\.00/i).length).toBeGreaterThan(0);
    expect(calls.some((call) => call.path === "/bookings/9/cancel")).toBe(false);

    await userEvent.click(within(dialog).getByRole("button", { name: "Confirm Cancellation" }));
    expect(await screen.findByText("This Booking Is Refunded.")).toBeInTheDocument();
    expect(calls.find((call) => call.path === "/bookings/9/cancel")!.body).toEqual({ ticket_ids: [1] });
  });

  it("shows the server message when the flight is closed", async () => {
    mock_api({
      ...auth,
      "GET /bookings/9": () => ok(booking([ticket()])),
      "POST /bookings/9/cancel_preview": () => fail(409, "conflict", "flight PR101 is closed for changes, so its tickets can no longer be cancelled online"),
    });
    render(<App />);
    await userEvent.click(await screen.findByRole("button", { name: "Cancel Tickets" }));
    expect(await screen.findByText(/closed for changes/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Confirm Cancellation" })).toBeDisabled();
  });
});

describe("notifications", () => {
  it("lists notifications and marks them read", async () => {
    window.history.pushState({}, "", "/notifications");
    const { calls } = mock_api({
      ...auth,
      "GET /notifications": () => ok([{ id: 1, type: "flight_delayed", body: "booking ABC234: flight PR101 is delayed by 45 minutes.", read: false, created_at: hours(-1) }]),
      "POST /notifications/read_all": () => ok({ updated: 1 }),
    });
    render(<App />);
    expect(await screen.findByText(/delayed by 45 minutes/i)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Mark All as Read" }));
    await vi.waitFor(() => expect(calls.some((call) => call.path === "/notifications/read_all")).toBe(true));
  });

  it("shows an empty state", async () => {
    window.history.pushState({}, "", "/notifications");
    mock_api({ ...auth, "GET /notifications": () => ok([]) });
    render(<App />);
    expect(await screen.findByRole("heading", { name: "No Notifications" })).toBeInTheDocument();
  });
});
