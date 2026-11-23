import fs from "node:fs";
import path from "node:path";
import Database, { type Database as Db } from "better-sqlite3";
import { SCHEMA_SQL } from "./schema.js";

export type { Db };

/** create tables if they are missing. safe to run on every start. */
export function apply_schema(db: Db): void {
  db.exec(SCHEMA_SQL);
  // database files made before a column existed get it added once
  const missing = [
    { table: "aircraft", column: "exit_rows", ddl: "TEXT NOT NULL DEFAULT ''" },
    { table: "booking", column: "promo_code", ddl: "TEXT" },
  ];
  for (const { table, column, ddl } of missing) {
    const columns = db.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[];
    if (!columns.some((item) => item.name === column)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${ddl}`);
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
