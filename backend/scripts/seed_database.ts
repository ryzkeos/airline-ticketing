import "dotenv/config";
import fs from "node:fs";
import { load_environment } from "../src/config/environment.js";
import { open_database } from "../src/infrastructure/database/connection.js";
import { seed_admin } from "../src/modules/auth/seed_admin.js";
import { seed_sample_data } from "./sample_data.js";

// seeds the first admin, then sample data (airports, aircraft, flights, prices, promos,
// customers and bookings) when the database has no flights yet. safe to run again.
// with --refresh the database file is deleted first, so every date is placed from today again.
async function main() {
  const env = load_environment();
  if (process.argv.includes("--refresh")) {
    for (const suffix of ["", "-wal", "-shm", "-journal"]) fs.rmSync(`${env.DATABASE_PATH}${suffix}`, { force: true });
    console.log("database deleted, seeding again from today");
  }
  const db = open_database(env.DATABASE_PATH);

  const result = await seed_admin(db, env);
  console.log(
    result === "created"
      ? `admin created: ${env.SEED_ADMIN_EMAIL}`
      : `admin already exists: ${env.SEED_ADMIN_EMAIL}`,
  );
  const sample = await seed_sample_data(db, env);
  console.log(
    sample === "skipped"
      ? "sample data skipped: flights already exist"
      : `sample data created: ${sample.airports} airports, ${sample.flights} flights, ${sample.customers} customers, ${sample.bookings} bookings`,
  );
  if (sample === "skipped") {
    const upcoming = db.prepare("SELECT COUNT(*) AS n FROM flight WHERE departure_at > ?").get(new Date().toISOString()) as { n: number };
    if (upcoming.n === 0) console.log("every flight is in the past, run npm run seed:refresh to place them from today (this deletes all data)");
  }
  db.close();
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
