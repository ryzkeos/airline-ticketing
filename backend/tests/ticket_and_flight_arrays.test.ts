import { describe, expect, it } from "vitest";
import { flights_departing_between, load_sorted_flights } from "../src/modules/flight_search/flight_array.js";
import {
  build_ticket_array,
  find_ticket_by_seat,
  load_ticket_array,
  passenger_names_by_seat,
} from "../src/modules/seat_array/index.js";
import { add_flight, create_world } from "./helpers/fixtures.js";

describe("ticket array", () => {
  const tickets = [
    { id: 1, seat_label: "10A" },
    { id: 2, seat_label: null }, // infant, no seat
    { id: 3, seat_label: "2B" },
    { id: 4, seat_label: "2A" },
    { id: 5, seat_label: "1C" },
  ];

  it("keeps only seated tickets, sorted by seat number", () => {
    expect(build_ticket_array(tickets).map((t) => t.seat_label)).toEqual(["1C", "2A", "2B", "10A"]);
  });

  it("finds a passenger by seat with binary search", () => {
    const sorted = build_ticket_array(tickets);
    expect(find_ticket_by_seat(sorted, "2B")?.id).toBe(3);
    expect(find_ticket_by_seat(sorted, "10A")?.id).toBe(1);
    expect(find_ticket_by_seat(sorted, "9Z")).toBeUndefined();
    expect(find_ticket_by_seat([], "1A")).toBeUndefined();
  });

  it("loads live tickets of a flight from the database, sorted by seat", () => {
    const w = create_world();
    w.db
      .prepare(
        `INSERT INTO booking (pnr, user_id, trip_type, contact_name, contact_email, contact_phone,
          contact_address, subtotal, total) VALUES ('PNR001', ?, 'one_way', 'A B', 'a@x.com', '1', 'x', 0, 0)`,
      )
      .run(w.user_a);
    const passenger = w.db.prepare(
      `INSERT INTO passenger (booking_id, passenger_type, title, first_name, last_name, date_of_birth,
        gender, nationality, id_type, id_number, id_expiry, email, phone, address,
        emergency_contact_name, emergency_contact_phone)
       VALUES (1, 'adult', 'mr', ?, 'Cruz', '1990-01-01', 'male', 'PH', 'passport', ?, '2035-01-01',
        'a@x.com', '1', 'x', 'E', '2')`,
    );
    const ticket = w.db.prepare(
      `INSERT INTO ticket (ticket_number, booking_id, passenger_id, flight_id, seat_label, class, fare,
        baggage_kg, boarding_group, status, qr_code_data)
       VALUES (?, 1, ?, ?, ?, 'economy', 100, 20, 'C', ?, 'qr')`,
    );
    const p1 = Number(passenger.run("Zed", "P1").lastInsertRowid);
    const p2 = Number(passenger.run("Amy", "P2").lastInsertRowid);
    const p3 = Number(passenger.run("Old", "P3").lastInsertRowid);
    ticket.run("T1", p1, w.flight_id, "6A", "booked");
    ticket.run("T2", p2, w.flight_id, "5H", "checked_in");
    ticket.run("T3", p3, w.flight_id, "5A", "cancelled"); // not live

    const loaded = load_ticket_array(w.db, w.flight_id);
    expect(loaded.map((t) => t.seat_label)).toEqual(["5H", "6A"]);
    expect(find_ticket_by_seat(loaded, "6A")?.passenger_name).toBe("Zed Cruz");
    expect(passenger_names_by_seat(loaded).get("5H")).toBe("Amy Cruz");
  });
});

describe("flight array", () => {
  it("keeps non deleted flights sorted by departure time", () => {
    const w = create_world();
    add_flight(w.db, "AT300", "2027-03-03T01:00:00.000Z");
    add_flight(w.db, "AT200", "2027-03-02T01:00:00.000Z");
    const gone = add_flight(w.db, "AT250", "2027-03-02T05:00:00.000Z");
    w.db.prepare("UPDATE flight SET deleted_at = '2027-01-01T00:00:00.000Z' WHERE id = ?").run(gone);
    expect(load_sorted_flights(w.db).map((f) => f.flight_number)).toEqual(["AT100", "AT200", "AT300"]);
  });

  it("slices the date range with binary search", () => {
    const sorted = Array.from({ length: 10 }, (_, i) => ({
      id: i,
      departure_at: `2027-03-${String(i + 1).padStart(2, "0")}T08:00:00.000Z`,
    }));
    const slice = flights_departing_between(sorted, "2027-03-03T00:00:00.000Z", "2027-03-06T00:00:00.000Z");
    expect(slice.map((f) => f.id)).toEqual([2, 3, 4]);
    expect(flights_departing_between(sorted, "2030-01-01T00:00:00.000Z", "2030-01-02T00:00:00.000Z")).toEqual([]);
    expect(flights_departing_between(sorted, "2027-03-05T08:00:00.000Z", "2027-03-05T08:00:00.001Z").map((f) => f.id)).toEqual([4]);
    expect(flights_departing_between([], "a", "b")).toEqual([]);
  });
});
