import fs from "node:fs";
import path from "node:path";
import Database, { type Database as Db } from "better-sqlite3";
import { SCHEMA_SQL } from "./schema.js";

export type { Db };

/** create tables if they are missing. safe to run on every start. */
export function apply_schema(db: Db): void {
  db.exec(SCHEMA_SQL);
  // a database file made before exit_rows existed gets the column added once
  const columns = db.prepare("PRAGMA table_info(aircraft)").all() as { name: string }[];
  if (!columns.some((column) => column.name === "exit_rows")) {
    db.exec("ALTER TABLE aircraft ADD COLUMN exit_rows TEXT NOT NULL DEFAULT ''");
  }
}

/**
 * open the local sqlite file (or ":memory:" in tests) and make sure the schema exists.
 * foreign keys are always on. wal keeps reads fast while a seat transaction runs.
 */
export function open_database(file_path: string): Db {
  if (file_path !== ":memory:") {
    fs.mkdirSync(path.dirname(path.resolve(file_path)), { recursive: true });
  }
  const db = new Database(file_path);
  db.pragma("foreign_keys = ON");
  if (file_path !== ":memory:") db.pragma("journal_mode = WAL");
  apply_schema(db);
  return db;
}
