import { Router } from "express";
import { z } from "zod";
import type { AppContext } from "../../core/app_context.js";
import { write_audit_log } from "../../core/audit/audit_log.js";
import { conflict_error, not_found_error, validation_error } from "../../core/errors/app_error.js";
import { SEAT_CLASSES } from "../../shared/constants/domain.js";
import { clean_text } from "../../shared/utils/text_utils.js";
import { preview_layout, type CabinInput } from "../seat_array/index.js";

type Db = AppContext["db"];

interface AircraftRow {
  id: number;
  model: string;
  registration: string;
  total_seats: number;
  rows: number;
  columns: number;
  exit_rows: string;
}

const cabin_schema = z
  .object({
    class: z.enum(SEAT_CLASSES),
    start_row: z.number().int().min(1).max(100),
    end_row: z.number().int().min(1).max(100),
    columns_layout: z
      .string()
      .transform((value) => value.trim())
      .pipe(z.string().regex(/^\d{1,2}(-\d{1,2})*$/, "use a form like 3-3 or 2-4-2")),
  })
  .refine((cabin) => cabin.end_row >= cabin.start_row, { message: "End Row Must Not Be Before Start Row", path: ["end_row"] });

const cabins_schema = z
  .array(cabin_schema)
  .min(1, "add at least one cabin")
  .max(SEAT_CLASSES.length)
  .refine((cabins) => new Set(cabins.map((cabin) => cabin.class)).size === cabins.length, "each class can only be used once");

const aircraft_schema = z.object({
  model: clean_text(80),
  registration: z
    .string()
    .transform((value) => value.trim().toUpperCase())
    .pipe(z.string().regex(/^[A-Z0-9-]{3,12}$/, "use letters, numbers and dashes, for example RP-C1234")),
  cabins: cabins_schema,
  // row numbers like "12, 13". empty means no exit rows.
  exit_rows: z
    .string()
    .default("")
    .transform((value) => value.replace(/\s+/g, ""))
    .pipe(z.string().regex(/^(\d{1,3}(,\d{1,3})*)?$/, "use row numbers separated by commas, like 12,13")),
});

const preview_schema = z.object({ cabins: cabins_schema });
const id_param = z.object({ id: z.coerce.number().int().positive() });

function load_cabins(db: Db, aircraft_id: number): CabinInput[] {
  return db
    .prepare("SELECT class, start_row, end_row, columns_layout FROM aircraft_cabin WHERE aircraft_id = ? ORDER BY start_row")
    .all(aircraft_id) as CabinInput[];
}

function flight_count(db: Db, aircraft_id: number): number {
  return (db.prepare("SELECT COUNT(*) AS n FROM flight WHERE aircraft_id = ?").get(aircraft_id) as { n: number }).n;
}

function describe(db: Db, aircraft: AircraftRow) {
  return {
    ...aircraft,
    exit_rows: parse_exit_rows(aircraft.exit_rows),
    cabins: load_cabins(db, aircraft.id),
    flight_count: flight_count(db, aircraft.id),
  };
}

export function parse_exit_rows(text: string): number[] {
  return text === "" ? [] : [...new Set(text.split(",").map(Number))].sort((a, b) => a - b);
}

/** exit rows must be real rows of the layout. returns the cleaned text to store. */
function checked_exit_rows(text: string, rows: number): string {
  const numbers = parse_exit_rows(text);
  const bad = numbers.find((row) => row < 1 || row > rows);
  if (bad !== undefined) throw validation_error("Some Fields Are Missing or Invalid", [{ field: "exit_rows", message: `Row ${bad} Is Not in the Layout (1 To ${rows})` }]);
  return numbers.join(",");
}

function find_aircraft(db: Db, id: number): AircraftRow | undefined {
  return db.prepare("SELECT * FROM aircraft WHERE id = ?").get(id) as AircraftRow | undefined;
}

const same_cabins = (a: readonly CabinInput[], b: readonly CabinInput[]) =>
  JSON.stringify([...a].sort((x, y) => x.start_row - y.start_row)) === JSON.stringify([...b].sort((x, y) => x.start_row - y.start_row));

function insert_cabins(db: Db, aircraft_id: number, cabins: readonly CabinInput[]) {
  const insert = db.prepare("INSERT INTO aircraft_cabin (aircraft_id, class, start_row, end_row, columns_layout) VALUES (?, ?, ?, ?, ?)");
  for (const cabin of cabins) insert.run(aircraft_id, cabin.class, cabin.start_row, cabin.end_row, cabin.columns_layout);
}

/** mounted under /api/admin, which already requires the admin role. */
export function create_admin_aircraft_router(context: AppContext): Router {
  const { db } = context;
  const router = Router();

  router.get("/aircraft", (_req, res) => {
    const rows = db.prepare("SELECT * FROM aircraft ORDER BY registration").all() as AircraftRow[];
    res.json({ data: rows.map((aircraft) => describe(db, aircraft)) });
  });

  // a preview of the seat map for cabins that are not saved yet. defined before /:id.
  router.post("/aircraft/preview", (req, res) => {
    const { cabins } = preview_schema.parse(req.body);
    res.json({ data: preview_layout(cabins) });
  });

  router.get("/aircraft/:id", (req, res) => {
    const { id } = id_param.parse(req.params);
    const aircraft = find_aircraft(db, id);
    if (!aircraft) throw not_found_error("Aircraft Not Found");
    const detail = describe(db, aircraft);
    res.json({ data: { ...detail, ...preview_layout(detail.cabins) } });
  });

  router.post("/aircraft", (req, res) => {
    const input = aircraft_schema.parse(req.body);
    const actor_id = (req.user as { id: number }).id;
    // the same build_layout that flights use, so a bad layout is refused here with a clear message
    const { dimensions } = preview_layout(input.cabins);

    const id = db
      .transaction(() => {
        if (db.prepare("SELECT 1 FROM aircraft WHERE registration = ?").get(input.registration)) {
          throw conflict_error(`An Aircraft With Registration ${input.registration} Already Exists`);
        }
        const result = db
          .prepare("INSERT INTO aircraft (model, registration, total_seats, rows, columns, exit_rows) VALUES (?, ?, ?, ?, ?, ?)")
          .run(input.model, input.registration, dimensions.total_seats, dimensions.rows, dimensions.columns, checked_exit_rows(input.exit_rows, dimensions.rows));
        const new_id = Number(result.lastInsertRowid);
        insert_cabins(db, new_id, input.cabins);
        write_audit_log(db, {
          actor_id,
          action: "aircraft.create",
          target_type: "aircraft",
          target_id: new_id,
          details: { model: input.model, registration: input.registration, total_seats: dimensions.total_seats },
        });
        return new_id;
      })
      .immediate();
    res.status(201).json({ data: describe(db, find_aircraft(db, id) as AircraftRow) });
  });

  router.put("/aircraft/:id", (req, res) => {
    const { id } = id_param.parse(req.params);
    const input = aircraft_schema.parse(req.body);
    const actor_id = (req.user as { id: number }).id;
    const { dimensions } = preview_layout(input.cabins);

    db.transaction(() => {
      const before = find_aircraft(db, id);
      if (!before) throw not_found_error("Aircraft Not Found");
      const clash = db.prepare("SELECT id FROM aircraft WHERE registration = ? AND id <> ?").get(input.registration, id);
      if (clash) throw conflict_error(`An Aircraft With Registration ${input.registration} Already Exists`);

      const layout_changed = !same_cabins(load_cabins(db, id), input.cabins);
      const used_by = flight_count(db, id);
      if (layout_changed && used_by > 0) {
        // flights copy the layout into their seat rows, so it cannot change underneath them
        throw conflict_error(`The Cabin Layout Cannot Change Because ${used_by} Flight(s) Use This Aircraft`);
      }

      db.prepare("UPDATE aircraft SET model = ?, registration = ?, total_seats = ?, rows = ?, columns = ?, exit_rows = ? WHERE id = ?").run(
        input.model,
        input.registration,
        dimensions.total_seats,
        dimensions.rows,
        dimensions.columns,
        checked_exit_rows(input.exit_rows, dimensions.rows),
        id,
      );
      if (layout_changed) {
        db.prepare("DELETE FROM aircraft_cabin WHERE aircraft_id = ?").run(id);
        insert_cabins(db, id, input.cabins);
      }
      write_audit_log(db, {
        actor_id,
        action: "aircraft.update",
        target_type: "aircraft",
        target_id: id,
        details: { before: { model: before.model, registration: before.registration }, after: { model: input.model, registration: input.registration }, layout_changed },
      });
    }).immediate();
    res.json({ data: describe(db, find_aircraft(db, id) as AircraftRow) });
  });

  router.delete("/aircraft/:id", (req, res) => {
    const { id } = id_param.parse(req.params);
    const actor_id = (req.user as { id: number }).id;
    db.transaction(() => {
      const aircraft = find_aircraft(db, id);
      if (!aircraft) throw not_found_error("Aircraft Not Found");
      const used_by = flight_count(db, id);
      if (used_by > 0) throw conflict_error(`Aircraft ${aircraft.registration} Is Used By ${used_by} Flight(s) and Cannot Be Deleted`);
      db.prepare("DELETE FROM aircraft WHERE id = ?").run(id);
      write_audit_log(db, { actor_id, action: "aircraft.delete", target_type: "aircraft", target_id: id, details: { registration: aircraft.registration } });
    }).immediate();
    res.json({ data: { deleted: true } });
  });

  return router;
}
