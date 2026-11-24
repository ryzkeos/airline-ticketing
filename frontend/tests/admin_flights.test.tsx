import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "../src/app";
import { ANA, fail, mock_api, ok } from "./helpers/mock_api";

const ADMIN = { ...ANA, role: "admin", first_name: "Boss" };
const MNL = { id: 1, code: "MNL", name: "Ninoy Aquino", city: "Manila", country: "Philippines", timezone: "Asia/Manila", flight_count: 1 };
const CEB = { id: 2, code: "CEB", name: "Mactan Cebu", city: "Cebu", country: "Philippines", timezone: "Asia/Manila", flight_count: 1 };
const A320 = {
  id: 1, model: "Airbus A320", registration: "RP-C1234", total_seats: 12, rows: 2, columns: 7, flight_count: 1,
  cabins: [{ class: "economy", start_row: 1, end_row: 2, columns_layout: "3-3" }],
};
const ROW = {
  id: 7, flight_number: "PR101", airline: "Test Air", departure_at: "2099-03-01T01:00:00.000Z", arrival_at: "2099-03-01T02:30:00.000Z",
  status: "delayed", delay_minutes: 25, origin_code: "MNL", destination_code: "CEB", aircraft_registration: "RP-C1234", total_seats: 12, booked_seats: 3,
};
const page = (rows: unknown[], total = rows.length) => ({ status: 200, body: { data: rows, meta: { page: 1, page_size: 15, total } } });

function detail(overrides: object = {}) {
  return {
    id: 7, flight_number: "PR101", airline: "Test Air", aircraft_id: 1, origin_airport_id: 1, destination_airport_id: 2,
    departure_at: "2099-03-01T01:00:00.000Z", arrival_at: "2099-03-01T02:30:00.000Z", duration_min: 90, terminal: "3", gate: "B7",
    boarding_at: "", checkin_open_at: "", checkin_close_at: "", status: "scheduled", delay_minutes: 0, delay_reason: null,
    meal_service: "snack", notes: null, origin: MNL, destination: CEB, aircraft: { id: 1, model: "Airbus A320", registration: "RP-C1234", total_seats: 12 },
    pricing: [{ class: "economy", base_price: 450000, cabin_baggage_kg: 7, checked_baggage_kg: 20, is_refundable: true, refund_percent: 70, change_fee: 50000 }],
    seat_extras: [{ type: "window", fee: 25000 }], seats_by_class: {}, usage: { held: 0, booked: 0, blocked: 0, total: 12, active_tickets: 0 },
    local: { departure_local: "2099-03-01T09:00", boarding_local: "2099-03-01T08:20", checkin_open_local: "2099-02-28T09:00", checkin_close_local: "2099-03-01T08:00", arrival_local: "2099-03-01T10:30" },
    ...overrides,
  };
}

beforeEach(() => {
  document.documentElement.setAttribute("data-theme", "dark");
  window.history.pushState({}, "", "/admin/flights");
});
afterEach(() => vi.unstubAllGlobals());

const base = {
  "GET /auth/me": () => ok(ADMIN),
  "GET /admin/airports": () => ok([MNL, CEB]),
  "GET /admin/aircraft": () => ok([A320]),
};

describe("flights page", () => {
  it("lists flights with a status that has words, not only color", async () => {
    mock_api({ ...base, "GET /admin/flights?page=1&page_size=15": () => page([ROW]) });
    render(<App />);
    const table = await screen.findByRole("region", { name: "Flights" });
    expect(within(table).getByText("PR101")).toBeInTheDocument();
    expect(within(table).getByText("Delayed 25 Min")).toBeInTheDocument();
    expect(within(table).getByText("3 / 12")).toBeInTheDocument();
  });

  it("shows an empty state and an error state", async () => {
    mock_api({ ...base, "GET /admin/flights?page=1&page_size=15": () => page([]) });
    const { unmount } = render(<App />);
    expect(await screen.findByRole("heading", { name: "No Flights Found" })).toBeInTheDocument();
    unmount();
    mock_api({ ...base, "GET /admin/flights?page=1&page_size=15": () => fail(500, "internal_error", "x") });
    render(<App />);
    expect(await screen.findByRole("button", { name: "Try Again" })).toBeInTheDocument();
  });

  it("fills the edit form from the flight, with prices in pesos", async () => {
    mock_api({ ...base, "GET /admin/flights?page=1&page_size=15": () => page([ROW]), "GET /admin/flights/7": () => ok(detail()) });
    render(<App />);
    await userEvent.click(await screen.findByRole("button", { name: "Edit PR101" }));
    const dialog = await screen.findByRole("dialog");
    expect(await within(dialog).findByLabelText("Flight Number")).toHaveValue("PR101");
    expect(within(dialog).getByLabelText("Base Price (PHP)")).toHaveValue("4500.00");
    expect(within(dialog).getByLabelText("Departure")).toHaveValue("2099-03-01T09:00");
    expect(within(dialog).getByLabelText("Window Fee (PHP)")).toHaveValue("250.00");
  });

  it("sends prices as cents when saving", async () => {
    const { calls } = mock_api({
      ...base,
      "GET /admin/flights?page=1&page_size=15": () => page([ROW]),
      "GET /admin/flights/7": () => ok(detail()),
      "PUT /admin/flights/7": () => ok(detail()),
    });
    render(<App />);
    await userEvent.click(await screen.findByRole("button", { name: "Edit PR101" }));
    const dialog = await screen.findByRole("dialog");
    const price = await within(dialog).findByLabelText("Base Price (PHP)");
    await userEvent.clear(price);
    await userEvent.type(price, "4750.50");
    await userEvent.click(within(dialog).getByRole("button", { name: "Save" }));
    await vi.waitFor(() => expect(calls.some((call) => call.method === "PUT")).toBe(true));
    const body = calls.find((call) => call.method === "PUT")!.body as { pricing: { base_price: number }[]; seat_extras: unknown[] };
    expect(body.pricing[0]!.base_price).toBe(475050);
    expect(body.seat_extras).toEqual([{ type: "window", fee: 25000 }]);
  });

  it("blocks a bad price before calling the server and keeps the input", async () => {
    const { calls } = mock_api({ ...base, "GET /admin/flights?page=1&page_size=15": () => page([ROW]), "GET /admin/flights/7": () => ok(detail()) });
    render(<App />);
    await userEvent.click(await screen.findByRole("button", { name: "Edit PR101" }));
    const dialog = await screen.findByRole("dialog");
    const price = await within(dialog).findByLabelText("Base Price (PHP)");
    await userEvent.clear(price);
    await userEvent.type(price, "abc");
    await userEvent.click(within(dialog).getByRole("button", { name: "Save" }));
    expect(await within(dialog).findByText("Enter a Price Like 4500.00")).toBeInTheDocument();
    expect(price).toHaveValue("abc");
    expect(calls.some((call) => call.method === "PUT")).toBe(false);
  });

  it("shows server problems and locks a departed flight", async () => {
    mock_api({ ...base, "GET /admin/flights?page=1&page_size=15": () => page([ROW]), "GET /admin/flights/7": () => ok(detail({ status: "departed" })) });
    render(<App />);
    await userEvent.click(await screen.findByRole("button", { name: "Edit PR101" }));
    const dialog = await screen.findByRole("dialog");
    expect(await within(dialog).findByText(/departed flight cannot be edited/i)).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "Save" })).toBeDisabled();
  });
});

describe("flight status", () => {
  const list = { ...base, "GET /admin/flights?page=1&page_size=15": () => page([{ ...ROW, status: "scheduled", delay_minutes: 0 }]) };

  it("asks for minutes and a reason before a delay, then sends them", async () => {
    const { calls } = mock_api({ ...list, "PUT /admin/flights/7/status": () => ok(detail()) });
    render(<App />);
    await userEvent.click(await screen.findByRole("button", { name: "Change Status of PR101" }));
    const dialog = await screen.findByRole("dialog");
    await userEvent.click(within(dialog).getByRole("button", { name: "Change Status" }));
    expect(await within(dialog).findByText("Enter Whole Minutes, 1 to 1440")).toBeInTheDocument();
    expect(calls.some((call) => call.method === "PUT")).toBe(false);
    await userEvent.type(within(dialog).getByLabelText("Delay (Minutes)"), "45");
    await userEvent.type(within(dialog).getByLabelText("Reason"), "weather");
    await userEvent.click(within(dialog).getByRole("button", { name: "Change Status" }));
    await vi.waitFor(() => expect(calls.some((call) => call.method === "PUT")).toBe(true));
    expect(calls.find((call) => call.method === "PUT")!.body).toEqual({ status: "delayed", delay_minutes: 45, reason: "weather" });
  });

  it("warns that cancelling refunds everyone", async () => {
    mock_api(list);
    render(<App />);
    await userEvent.click(await screen.findByRole("button", { name: "Change Status of PR101" }));
    const dialog = await screen.findByRole("dialog");
    await userEvent.selectOptions(within(dialog).getByLabelText("New Status"), "Cancelled");
    expect(within(dialog).getByText(/refunds every ticket/i)).toBeInTheDocument();
  });

  it("has no options for a final status", async () => {
    mock_api({ ...base, "GET /admin/flights?page=1&page_size=15": () => page([{ ...ROW, status: "arrived", delay_minutes: 0 }]) });
    render(<App />);
    await userEvent.click(await screen.findByRole("button", { name: "Change Status of PR101" }));
    expect(await screen.findByText(/cannot change status any more/i)).toBeInTheDocument();
  });
});
