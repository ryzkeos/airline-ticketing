import { beforeEach, describe, expect, it } from "vitest";
import { open_database, type Db } from "../src/infrastructure/database/connection.js";

let db: Db;

function add_user(email = "a@example.com"): number {
  return Number(
    db
      .prepare(
        `INSERT INTO user (first_name, last_name, email, phone, address, password_hash)
         VALUES ('A', 'B', ?, '1', 'x', 'h')`,
      )
      .run(email).lastInsertRowid,
  );
}

function add_flight(): number {
  db.prepare(`INSERT INTO airport (code, name, city, country, timezone) VALUES
    ('MNL', 'Ninoy Aquino', 'Manila', 'Philippines', 'Asia/Manila'),
    ('CEB', 'Mactan Cebu', 'Cebu', 'Philippines', 'Asia/Manila')`).run();
  db.prepare(
    `INSERT INTO aircraft (model, registration, total_seats, rows, columns)
     VALUES ('A320', 'RP-C1', 6, 1, 7)`,
  ).run();
  return Number(
    db
      .prepare(
        `INSERT INTO flight (flight_number, airline, aircraft_id, origin_airport_id,
          destination_airport_id, departure_at, arrival_at, duration_min, terminal, gate,
          boarding_at, checkin_open_at, checkin_close_at, meal_service)
         VALUES ('AT100', 'AT Air', 1, 1, 2, '2027-01-01T01:00:00.000Z', '2027-01-01T02:30:00.000Z',
          90, '1', 'A1', '2027-01-01T00:20:00.000Z', '2026-12-31T01:00:00.000Z',
          '2027-01-01T00:00:00.000Z', 'snack')`,
      )
      .run().lastInsertRowid,
  );
}

beforeEach(() => {
  db = open_database(":memory:");
});

describe("schema", () => {
  it("creates every table from the data model", () => {
    const names = db
      .prepare("SELECT name FROM sqlite_master WHERE type = 'table'")
      .all()
      .map((row) => (row as { name: string }).name);
    for (const table of [
      "user", "airport", "aircraft", "aircraft_cabin", "flight", "seat_price", "fare_rule",
      "seat_extra", "seat_state", "booking", "passenger", "ticket", "payment", "promo_code",
      "tax_fee_config", "flight_status_log", "notification", "audit_log", "password_reset",
      "session",
    ]) {
      expect(names).toContain(table);
    }
  });

  it("is safe to apply twice", () => {
    expect(() => open_database(":memory:")).not.toThrow();
  });

  it("rejects duplicate emails regardless of case", () => {
    add_user("Same@Example.com");
    expect(() => add_user("same@example.com")).toThrow();
  });

  it("rejects an unknown role", () => {
    expect(() =>
      db
        .prepare(
          `INSERT INTO user (first_name, last_name, email, phone, address, password_hash, role)
           VALUES ('A','B','r@example.com','1','x','h','root')`,
        )
        .run(),
    ).toThrow();
  });

  it("keeps one seat_state row per seat and enforces the held rule", () => {
    const flight_id = add_flight();
    const user_id = add_user();
    const insert = db.prepare(
      `INSERT INTO seat_state (flight_id, row, col, seat_label, class, state, hold_expires_at, held_by)
       VALUES (?, ?, ?, ?, 'economy', ?, ?, ?)`,
    );
    insert.run(flight_id, 0, 0, "1A", "available", null, null);
    expect(() => insert.run(flight_id, 0, 0, "1B", "available", null, null)).toThrow();
    expect(() => insert.run(flight_id, 0, 1, "1B", "held", null, null)).toThrow();
    expect(() => insert.run(flight_id, 0, 1, "1B", "bogus", null, null)).toThrow();
    expect(() =>
      insert.run(flight_id, 0, 1, "1B", "held", "2027-01-01T00:00:00.000Z", user_id),
    ).not.toThrow();
  });

  it("blocks two live tickets on the same seat but allows reuse after cancel", () => {
    const flight_id = add_flight();
    const user_id = add_user();
    db.prepare(
      `INSERT INTO booking (pnr, user_id, trip_type, contact_name, contact_email, contact_phone,
        contact_address, subtotal, total) VALUES ('ABC123', ?, 'one_way', 'A B', 'a@x.com', '1', 'x', 0, 0)`,
    ).run(user_id);
    const add_passenger = () =>
      Number(
        db
          .prepare(
            `INSERT INTO passenger (booking_id, passenger_type, title, first_name, last_name,
              date_of_birth, gender, nationality, id_type, id_number, id_expiry, email, phone,
              address, emergency_contact_name, emergency_contact_phone)
             VALUES (1, 'adult', 'mr', 'A', 'B', '1990-01-01', 'male', 'PH', 'passport', 'P1',
              '2035-01-01', 'a@x.com', '1', 'x', 'E', '2')`,
          )
          .run().lastInsertRowid,
      );
    const p1 = add_passenger();
    const p2 = add_passenger();
    const ticket = db.prepare(
      `INSERT INTO ticket (ticket_number, booking_id, passenger_id, flight_id, seat_label, class,
        fare, baggage_kg, boarding_group, status, qr_code_data)
       VALUES (?, 1, ?, ?, '1A', 'economy', 100, 20, 'C', ?, 'qr')`,
    );
    ticket.run("T1", p1, flight_id, "booked");
    expect(() => ticket.run("T2", p2, flight_id, "booked")).toThrow();
    db.prepare("UPDATE ticket SET status = 'cancelled' WHERE ticket_number = 'T1'").run();
    expect(() => ticket.run("T2", p2, flight_id, "booked")).not.toThrow();
  });

  it("requires infants to link to an adult and adults not to", () => {
    add_user();
    db.prepare(
      `INSERT INTO booking (pnr, user_id, trip_type, contact_name, contact_email, contact_phone,
        contact_address, subtotal, total) VALUES ('ABC123', 1, 'one_way', 'A B', 'a@x.com', '1', 'x', 0, 0)`,
    ).run();
    const insert = (type: string, linked: number | null) =>
      db
        .prepare(
          `INSERT INTO passenger (booking_id, passenger_type, linked_adult_id, title, first_name,
            last_name, date_of_birth, gender, nationality, id_type, id_number, id_expiry, email,
            phone, address, emergency_contact_name, emergency_contact_phone)
           VALUES (1, ?, ?, 'mr', 'A', 'B', '1990-01-01', 'male', 'PH', 'passport', 'P1',
            '2035-01-01', 'a@x.com', '1', 'x', 'E', '2')`,
        )
        .run(type, linked);
    expect(() => insert("infant", null)).toThrow();
    expect(() => insert("adult", 1)).toThrow();
    insert("adult", null);
    expect(() => insert("infant", 1)).not.toThrow();
  });

  it("rejects a flight that lands before it departs", () => {
    add_flight();
    expect(() =>
      db
        .prepare(
          `INSERT INTO flight (flight_number, airline, aircraft_id, origin_airport_id,
            destination_airport_id, departure_at, arrival_at, duration_min, terminal, gate,
            boarding_at, checkin_open_at, checkin_close_at, meal_service)
           VALUES ('AT200', 'AT Air', 1, 1, 2, '2027-01-02T05:00:00.000Z', '2027-01-02T04:00:00.000Z',
            60, '1', 'A1', 'a', 'b', 'c', 'none')`,
        )
        .run(),
    ).toThrow();
  });
});
