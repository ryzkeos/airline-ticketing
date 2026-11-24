import { Router } from "express";
import { z } from "zod";
import type { AppContext } from "../../core/app_context.js";
import { write_audit_log } from "../../core/audit/audit_log.js";
import { conflict_error, not_found_error } from "../../core/errors/app_error.js";
import { clean_text } from "../../shared/utils/text_utils.js";
import { is_valid_time_zone } from "../../shared/utils/time_utils.js";

export interface AirportRow {
  id: number;
  code: string;
  name: string;
  city: string;
  country: string;
  timezone: string;
}

export const airport_schema = z.object({
  code: z
    .string()
    .transform((value) => value.trim().toUpperCase())
    .pipe(z.string().regex(/^[A-Z]{3}$/, "must be a 3 letter airport code, for example MNL")),
  name: clean_text(120),
  city: clean_text(80),
  country: clean_text(80),
  timezone: z
    .string()
    .transform((value) => value.trim())
    .pipe(z.string().refine(is_valid_time_zone, "must be a time zone name, for example Asia/Manila")),
});

const id_param = z.object({ id: z.coerce.number().int().positive() });

export function find_airport(db: AppContext["db"], id: number): AirportRow | undefined {
  return db.prepare("SELECT * FROM airport WHERE id = ?").get(id) as AirportRow | undefined;
}

function with_usage(db: AppContext["db"], airport: AirportRow) {
  const used = db
    .prepare("SELECT COUNT(*) AS n FROM flight WHERE origin_airport_id = ? OR destination_airport_id = ?")
    .get(airport.id, airport.id) as { n: number };
  return { ...airport, flight_count: used.n };
}

/** any logged in user can read the airports, the search form needs them. */
export function create_airport_read_router(context: AppContext): Router {
  const router = Router();
  router.get("/", (_req, res) => {
    const rows = context.db.prepare("SELECT * FROM airport ORDER BY code").all() as AirportRow[];
    res.json({ data: rows });
  });
  return router;
}

/** mounted under /api/admin, which already requires the admin role. */
export function create_admin_airport_router(context: AppContext): Router {
  const { db } = context;
  const router = Router();

  router.get("/airports", (_req, res) => {
    const rows = (db.prepare("SELECT * FROM airport ORDER BY code").all() as AirportRow[]).map((airport) =>
      with_usage(db, airport),
    );
    res.json({ data: rows });
  });

  router.post("/airports", (req, res) => {
    const input = airport_schema.parse(req.body);
    const actor_id = (req.user as { id: number }).id;
    const created = db
      .transaction(() => {
        if (db.prepare("SELECT 1 FROM airport WHERE code = ?").get(input.code)) {
          throw conflict_error(`airport ${input.code} already exists`);
        }
        const result = db
          .prepare("INSERT INTO airport (code, name, city, country, timezone) VALUES (?, ?, ?, ?, ?)")
          .run(input.code, input.name, input.city, input.country, input.timezone);
        const id = Number(result.lastInsertRowid);
        write_audit_log(db, { actor_id, action: "airport.create", target_type: "airport", target_id: id, details: input });
        return id;
      })
      .immediate();
    res.status(201).json({ data: with_usage(db, find_airport(db, created) as AirportRow) });
  });

  router.put("/airports/:id", (req, res) => {
    const { id } = id_param.parse(req.params);
    const input = airport_schema.parse(req.body);
    const actor_id = (req.user as { id: number }).id;
    db.transaction(() => {
      const before = find_airport(db, id);
      if (!before) throw not_found_error("airport not found");
      const clash = db.prepare("SELECT id FROM airport WHERE code = ? AND id <> ?").get(input.code, id);
      if (clash) throw conflict_error(`airport ${input.code} already exists`);
      db.prepare("UPDATE airport SET code = ?, name = ?, city = ?, country = ?, timezone = ? WHERE id = ?").run(
        input.code,
        input.name,
        input.city,
        input.country,
        input.timezone,
        id,
      );
      write_audit_log(db, { actor_id, action: "airport.update", target_type: "airport", target_id: id, details: { before, after: input } });
    }).immediate();
    res.json({ data: with_usage(db, find_airport(db, id) as AirportRow) });
  });

  router.delete("/airports/:id", (req, res) => {
    const { id } = id_param.parse(req.params);
    const actor_id = (req.user as { id: number }).id;
    db.transaction(() => {
      const airport = find_airport(db, id);
      if (!airport) throw not_found_error("airport not found");
      const usage = with_usage(db, airport);
      if (usage.flight_count > 0) {
        throw conflict_error(`airport ${airport.code} is used by ${usage.flight_count} flight(s) and cannot be deleted`);
      }
      db.prepare("DELETE FROM airport WHERE id = ?").run(id);
      write_audit_log(db, { actor_id, action: "airport.delete", target_type: "airport", target_id: id, details: { code: airport.code } });
    }).immediate();
    res.json({ data: { deleted: true } });
  });

  return router;
}
