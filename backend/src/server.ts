import "dotenv/config";
import { create_app } from "./app.js";
import { load_environment } from "./config/environment.js";

const env = load_environment();

// the database connection is wired in with the data model branch.
// until then the server only needs a placeholder context.
const app = create_app({ db: undefined as never, env });

app.listen(env.PORT, () => {
  console.log(`airline-ticketing backend listening on http://localhost:${env.PORT}`);
});
