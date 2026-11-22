import "dotenv/config";
import { create_app } from "./app.js";
import { load_environment } from "./config/environment.js";
import { open_database } from "./infrastructure/database/connection.js";

const env = load_environment();
const db = open_database(env.DATABASE_PATH);
const app = create_app({ db, env });

app.listen(env.PORT, () => {
  console.log(`airline-ticketing backend listening on http://localhost:${env.PORT}`);
});
