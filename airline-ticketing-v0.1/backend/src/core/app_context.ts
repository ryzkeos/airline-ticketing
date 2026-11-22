import type { Db } from "../infrastructure/database/connection.js";
import type { Environment } from "../config/environment.js";

export interface AppContext {
  db: Db;
  env: Environment;
}
