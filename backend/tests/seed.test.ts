import { describe, expect, it } from "vitest";
import { load_environment } from "../src/config/environment.js";
import { open_database } from "../src/infrastructure/database/connection.js";
import { seed_admin } from "../src/modules/auth/seed_admin.js";
import { seed_sample_data } from "../scripts/sample_data.js";

describe("seed", () => {
  it("creates sample data once and skips the second run", async () => {
    const env = load_environment({});
    const db = open_database(":memory:");
    await seed_admin(db, env);
    const result = await seed_sample_data(db, env);
    expect(result).toEqual({ airports: 6, flights: 12, bookings: 6, customers: 3 });
    const count = (sql: string) => (db.prepare(sql).get() as { n: number }).n;
    expect(count("SELECT COUNT(*) n FROM flight")).toBe(12);
    expect(count("SELECT COUNT(*) n FROM flight WHERE status = 'delayed'")).toBe(1);
    expect(count("SELECT COUNT(*) n FROM flight WHERE status = 'cancelled'")).toBe(1);
    expect(count("SELECT COUNT(*) n FROM booking WHERE status = 'confirmed'")).toBe(5);
    expect(count("SELECT COUNT(*) n FROM booking WHERE status = 'refunded'")).toBe(1);
    expect(count("SELECT COUNT(*) n FROM booking WHERE trip_type = 'round_trip'")).toBe(1);
    expect(count("SELECT COUNT(*) n FROM promo_code")).toBe(2);
    const free = count("SELECT COUNT(*) n FROM seat_state WHERE state = 'available' AND flight_id = (SELECT id FROM flight WHERE flight_number = 'PR109')");
    expect(free).toBe(3 + 12); // 3 economy seats left, plus the untouched business cabin
    expect(await seed_sample_data(db, env)).toBe("skipped");
  }, 30000);
});
