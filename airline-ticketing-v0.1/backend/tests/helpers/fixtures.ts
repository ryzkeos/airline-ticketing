import { open_database, type Db } from "../../src/infrastructure/database/connection.js";
import { init_flight_seats } from "../../src/modules/seat_array/index.js";

/**
 * test aircraft: 6 rows, 10 columns, 38 seats.
 *  row 1     first            1-2-1   (padded)
 *  row 2     business         2-2     (padded)
 *  rows 3-4  premium_economy  2-3-2   (padded on the right)
 *  rows 5-6  economy          2-4-2
 */
export const TEST_AIRCRAFT = { rows: 6, columns: 10, total_seats: 38 };

export function add_user(db: Db, email: string, role: "admin" | "user" = "user"): number {
  return Number(
    db
      .prepare(
        `INSERT INTO user (first_name, last_name, email, phone, address, password_hash, role)
         VALUES ('Test', ?, ?, '0917', 'somewhere', 'hash', ?)`,
      )
      .run(email.split("@")[0], email, role).lastInsertRowid,
  );
}

export interface TestWorld {
  db: Db;
  flight_id: number;
  user_a: number;
  user_b: number;
}

export function create_world(): TestWorld {
  const db = open_database(":memory:");
  db.prepare(
    `INSERT INTO airport (code, name, city, country, timezone) VALUES
      ('MNL', 'Ninoy Aquino International', 'Manila', 'Philippines', 'Asia/Manila'),
      ('CEB', 'Mactan Cebu International', 'Cebu', 'Philippines', 'Asia/Manila')`,
  ).run();
  db.prepare(
    `INSERT INTO aircraft (model, registration, total_seats, rows, columns)
     VALUES ('Test 320', 'RP-T001', ?, ?, ?)`,
  ).run(TEST_AIRCRAFT.total_seats, TEST_AIRCRAFT.rows, TEST_AIRCRAFT.columns);
  const cabin = db.prepare(
    `INSERT INTO aircraft_cabin (aircraft_id, class, start_row, end_row, columns_layout)
     VALUES (1, ?, ?, ?, ?)`,
  );
  cabin.run("first", 1, 1, "1-2-1");
  cabin.run("business", 2, 2, "2-2");
  cabin.run("premium_economy", 3, 4, "2-3-2");
  cabin.run("economy", 5, 6, "2-4-2");

  const flight_id = add_flight(db, "AT100", "2027-03-01T01:00:00.000Z");
  const user_a = add_user(db, "alice@example.com");
  const user_b = add_user(db, "bob@example.com");
  init_flight_seats(db, flight_id);
  return { db, flight_id, user_a, user_b };
}

export function add_flight(db: Db, flight_number: string, departure_at: string): number {
  const departure = new Date(departure_at);
  const plus = (minutes: number) => new Date(departure.getTime() + minutes * 60_000).toISOString();
  return Number(
    db
      .prepare(
        `INSERT INTO flight (flight_number, airline, aircraft_id, origin_airport_id,
          destination_airport_id, departure_at, arrival_at, duration_min, terminal, gate,
          boarding_at, checkin_open_at, checkin_close_at, meal_service)
         VALUES (?, 'AT Air', 1, 1, 2, ?, ?, 90, '3', 'B7', ?, ?, ?, 'snack')`,
      )
      .run(
        flight_number,
        departure_at,
        plus(90),
        plus(-40),
        plus(-24 * 60),
        plus(-60),
      ).lastInsertRowid,
  );
}
