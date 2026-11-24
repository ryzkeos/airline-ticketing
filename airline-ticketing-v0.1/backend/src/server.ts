import "dotenv/config";
import { create_app } from "./app.js";
import { load_environment } from "./config/environment.js";
import { open_database } from "./infrastructure/database/connection.js";
import { rebuild_hold_queue, start_hold_sweeper } from "./modules/seat_array/index.js";

const env = load_environment();
const db = open_database(env.DATABASE_PATH);

// holds survive a restart in the database, so the expiry queue is rebuilt from it.
rebuild_hold_queue(db);
start_hold_sweeper(db, env.HOLD_SWEEP_SECONDS * 1000);

const app = create_app({ db, env });

app.listen(env.PORT, env.HOST, () => {
  console.log(`airline-ticketing backend listening on http://${env.HOST}:${env.PORT}`);
});
