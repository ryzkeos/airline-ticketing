import "dotenv/config";
import { load_environment } from "../src/config/environment.js";
import { open_database } from "../src/infrastructure/database/connection.js";
import { seed_admin } from "../src/modules/auth/seed_admin.js";

// phase 1 seeds the first admin only. airports, aircraft, flights, prices and sample
// bookings are added in later phases, in this same script.
async function main() {
  const env = load_environment();
  const db = open_database(env.DATABASE_PATH);

  const result = await seed_admin(db, env);
  console.log(
    result === "created"
      ? `admin created: ${env.SEED_ADMIN_EMAIL}`
      : `admin already exists: ${env.SEED_ADMIN_EMAIL}`,
  );
  db.close();
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
