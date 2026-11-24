import { Router } from "express";
import { z } from "zod";
import type { AppContext } from "../../core/app_context.js";
import { write_audit_log } from "../../core/audit/audit_log.js";
import { conflict_error, not_found_error, validation_error } from "../../core/errors/app_error.js";
import { FLIGHT_STATUSES, SEAT_CLASSES, SEAT_EXTRA_TYPES, type SeatClass } from "../../shared/constants/domain.js";
import { page_offset, page_query_schema, page_response } from "../../shared/utils/pagination.js";
import { clean_optional_text, clean_text, title_case } from "../../shared/utils/text_utils.js";
import { local_to_utc, minutes_between, utc_to_local } from "../../shared/utils/time_utils.js";
import { drop_cached_seat_map, init_flight_seats } from "../seat_array/index.js";
import { change_flight_status, status_change_schema } from "./flight_status.js";
import { find_flight, flight_usage, get_flight_detail, load_pricing, type FlightRecord } from "./flight_service.js";

type Db = AppContext["db"];

const money = z.number().int("must be a whole number of cents").min(0).max(100_000_000);
const local_time = z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/, "use the form 2027-03-01T09:30");

const class_pricing_schema = z.object({
  class: z.enum(SEAT_CLASSES),
  base_price: money,
  cabin_baggage_kg: z.number().int().min(0).max(50),
  checked_baggage_kg: z.number().int().min(0).max(100),
  is_refundable: z.boolean(),
  refund_percent: z.number().int().min(0).max(100),
  change_fee: money,
});

export const flight_schema = z.object({
  flight_number: z
    .string()
    .transform((value) => value.replace(/\s+/g, "").toUpperCase())
    .pipe(z.string().regex(/^[A-Z0-9]{2,3}\d{1,4}$/, "use a form like PR101")),
  airline: clean_text(80),
  aircraft_id: z.number().int().positive(),
  origin_airport_id: z.number().int().positive(),
  destination_airport_id: z.number().int().positive(),
  // typed in the origin airport time zone
  departure_local: local_time,
  boarding_local: local_time,
  checkin_open_local: local_time,
  checkin_close_local: local_time,
  // typed in the destination airport time zone
  arrival_local: local_time,
  terminal: clean_text(10),
  gate: clean_text(10),
  meal_service: clean_text(60),
  notes: clean_optional_text(500),
  pricing: z.array(class_pricing_schema).min(1).max(SEAT_CLASSES.length),
  seat_extras: z
    .array(z.object({ type: z.enum(SEAT_EXTRA_TYPES), fee: money }))
    .max(SEAT_EXTRA_TYPES.length)
    .default([])
    .refine((extras) => new Set(extras.map((extra) => extra.type)).size === extras.length, "each extra can only be listed once"),
});
export type FlightInput = z.infer<typeof flight_schema>;

const list_query = page_query_schema.extend({
  q: z.string().trim().max(60).optional(),
  status: z.enum(FLIGHT_STATUSES).optional(),
  origin: z.coerce.number().int().positive().optional(),
  destination: z.coerce.number().int().positive().optional(),
  from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
});

const id_param = z.object({ id: z.coerce.number().int().positive() });

/** states a flight cannot be edited or deleted in. */
const FROZEN = new Set(["departed", "arrived", "cancelled"]);

interface Resolved {
  departure_at: string;
  arrival_at: string;
  boarding_at: string;
  checkin_open_at: string;
  checkin_close_at: string;
  duration_min: number;
}

function fail_fields(problems: { field: string; message: string }[]): never {
  throw validation_error("Some Fields Are Missing or Invalid", problems);
}

/** checks references and times, and turns local times into utc. everything wrong is reported at once. */
function resolve_input(db: Db, input: FlightInput, options: { require_future: boolean }): Resolved {
  const problems: { field: string; message: string }[] = [];

  const origin = db.prepare("SELECT timezone FROM airport WHERE id = ?").get(input.origin_airport_id) as { timezone: string } | undefined;
  const destination = db.prepare("SELECT timezone FROM airport WHERE id = ?").get(input.destination_airport_id) as { timezone: string } | undefined;
  if (!origin) problems.push({ field: "origin_airport_id", message: "Airport Not Found" });
  if (!destination) problems.push({ field: "destination_airport_id", message: "Airport Not Found" });
  if (input.origin_airport_id === input.destination_airport_id) {
    problems.push({ field: "destination_airport_id", message: "Must Be Different From the Origin" });
  }

  const aircraft = db.prepare("SELECT id FROM aircraft WHERE id = ?").get(input.aircraft_id);
  if (!aircraft) problems.push({ field: "aircraft_id", message: "Aircraft Not Found" });
  else {
    const classes = (db.prepare("SELECT class FROM aircraft_cabin WHERE aircraft_id = ?").all(input.aircraft_id) as { class: SeatClass }[]).map((row) => row.class);
    const priced = input.pricing.map((entry) => entry.class);
    if (new Set(priced).size !== priced.length) problems.push({ field: "pricing", message: "Each Class Can Only Be Priced Once" });
    for (const missing of classes.filter((value) => !priced.includes(value))) {
      problems.push({ field: "pricing", message: `${title_case(missing)} Needs a Price and Fare Rule` });
    }
    for (const extra of priced.filter((value) => !classes.includes(value))) {
      problems.push({ field: "pricing", message: `This Aircraft Has No ${title_case(extra)} Cabin` });
    }
  }
  for (const [index, entry] of input.pricing.entries()) {
    if (!entry.is_refundable && entry.refund_percent !== 0) {
      problems.push({ field: `pricing.${index}.refund_percent`, message: "Must Be 0 When the Fare Is Not Refundable" });
    }
  }

  const convert = (value: string, zone: string | undefined, field: string): Date | null => {
    if (!zone) return null;
    const date = local_to_utc(value, zone);
    if (!date) problems.push({ field, message: "Is Not a Real Date and Time" });
    return date;
  };
  const departure = convert(input.departure_local, origin?.timezone, "departure_local");
  const boarding = convert(input.boarding_local, origin?.timezone, "boarding_local");
  const open = convert(input.checkin_open_local, origin?.timezone, "checkin_open_local");
  const close = convert(input.checkin_close_local, origin?.timezone, "checkin_close_local");
  const arrival = convert(input.arrival_local, destination?.timezone, "arrival_local");

  if (departure && arrival && arrival <= departure) problems.push({ field: "arrival_local", message: "Must Be After the Departure" });
  if (departure && boarding && boarding >= departure) problems.push({ field: "boarding_local", message: "Must Be Before the Departure" });
  if (open && close && open >= close) problems.push({ field: "checkin_close_local", message: "Must Be After Check In Opens" });
  if (departure && close && close >= departure) problems.push({ field: "checkin_close_local", message: "Must Be Before the Departure" });
  if (options.require_future && departure && departure <= new Date()) {
    problems.push({ field: "departure_local", message: "Must Be in the Future" });
  }

  if (problems.length > 0 || !departure || !arrival || !boarding || !open || !close) fail_fields(problems);
  return {
    departure_at: departure.toISOString(),
    arrival_at: arrival.toISOString(),
    boarding_at: boarding.toISOString(),
    checkin_open_at: open.toISOString(),
    checkin_close_at: close.toISOString(),
    duration_min: minutes_between(departure, arrival),
  };
}

function assert_number_free(db: Db, input: FlightInput, departure_at: string, except_id?: number) {
  const clash = db
    .prepare("SELECT id FROM flight WHERE flight_number = ? AND departure_at = ? AND deleted_at IS NULL AND id <> ?")
    .get(input.flight_number, departure_at, except_id ?? 0);
  if (clash) throw conflict_error(`Flight ${input.flight_number} Already Departs at That Time`);
}

function write_children(db: Db, flight_id: number, input: FlightInput) {
  db.prepare("DELETE FROM seat_price WHERE flight_id = ?").run(flight_id);
  db.prepare("DELETE FROM fare_rule WHERE flight_id = ?").run(flight_id);
  db.prepare("DELETE FROM seat_extra WHERE flight_id = ?").run(flight_id);
  const price = db.prepare("INSERT INTO seat_price (flight_id, class, base_price) VALUES (?, ?, ?)");
  const rule = db.prepare(
    `INSERT INTO fare_rule (flight_id, class, cabin_baggage_kg, checked_baggage_kg, is_refundable, refund_percent, change_fee)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
  );
  for (const entry of input.pricing) {
    price.run(flight_id, entry.class, entry.base_price);
    rule.run(flight_id, entry.class, entry.cabin_baggage_kg, entry.checked_baggage_kg, entry.is_refundable ? 1 : 0, entry.refund_percent, entry.change_fee);
  }
  const extra = db.prepare("INSERT INTO seat_extra (flight_id, type, fee) VALUES (?, ?, ?)");
  for (const item of input.seat_extras) extra.run(flight_id, item.type, item.fee);
}

/** the flight with its times as the admin typed them, so the edit form can be filled in. */
function with_local_times(db: Db, detail: ReturnType<typeof get_flight_detail>) {
  const origin_zone = (detail.origin as { timezone: string }).timezone;
  const destination_zone = (detail.destination as { timezone: string }).timezone;
  return {
    ...detail,
    local: {
      departure_local: utc_to_local(detail.departure_at, origin_zone),
      boarding_local: utc_to_local(detail.boarding_at, origin_zone),
      checkin_open_local: utc_to_local(detail.checkin_open_at, origin_zone),
      checkin_close_local: utc_to_local(detail.checkin_close_at, origin_zone),
      arrival_local: utc_to_local(detail.arrival_at, destination_zone),
    },
  };
}

const actor_id_of = (req: { user?: unknown }) => (req.user as { id: number }).id;

/** mounted under /api/admin, which already requires the admin role. */
export function create_admin_flight_router(context: AppContext): Router {
  const { db } = context;
  const router = Router();

  router.get("/flights", (req, res) => {
    const query = list_query.parse(req.query);
    const where = ["f.deleted_at IS NULL"];
    const params: (string | number)[] = [];
    if (query.q) {
      where.push("(f.flight_number LIKE ? OR f.airline LIKE ?)");
      const like = `%${query.q.replace(/[%_]/g, "")}%`;
      params.push(like, like);
    }
    if (query.status) (where.push("f.status = ?"), params.push(query.status));
    if (query.origin) (where.push("f.origin_airport_id = ?"), params.push(query.origin));
    if (query.destination) (where.push("f.destination_airport_id = ?"), params.push(query.destination));
    if (query.from) (where.push("f.departure_at >= ?"), params.push(`${query.from}T00:00:00.000Z`));
    if (query.to) (where.push("f.departure_at < ?"), params.push(new Date(new Date(`${query.to}T00:00:00.000Z`).getTime() + 86_400_000).toISOString()));
    const clause = where.join(" AND ");

    const total = (db.prepare(`SELECT COUNT(*) AS n FROM flight f WHERE ${clause}`).get(...params) as { n: number }).n;
    const rows = db
      .prepare(
        `SELECT f.id, f.flight_number, f.airline, f.departure_at, f.arrival_at, f.status, f.delay_minutes,
                o.code AS origin_code, d.code AS destination_code, a.registration AS aircraft_registration,
                (SELECT COUNT(*) FROM seat_state s WHERE s.flight_id = f.id) AS total_seats,
                (SELECT COUNT(*) FROM seat_state s WHERE s.flight_id = f.id AND s.state = 'booked') AS booked_seats
           FROM flight f
           JOIN airport o ON o.id = f.origin_airport_id
           JOIN airport d ON d.id = f.destination_airport_id
           JOIN aircraft a ON a.id = f.aircraft_id
          WHERE ${clause}
          ORDER BY f.departure_at, f.id
          LIMIT ? OFFSET ?`,
      )
      .all(...params, query.page_size, page_offset(query));
    res.json(page_response(rows, query, total));
  });

  router.get("/flights/:id", (req, res) => {
    const { id } = id_param.parse(req.params);
    res.json({ data: with_local_times(db, get_flight_detail(db, id)) });
  });

  router.post("/flights", (req, res) => {
    const input = flight_schema.parse(req.body);
    const actor_id = (req.user as { id: number }).id;
    const times = resolve_input(db, input, { require_future: true });

    const id = db
      .transaction(() => {
        assert_number_free(db, input, times.departure_at);
        const result = db
          .prepare(
            `INSERT INTO flight (flight_number, airline, aircraft_id, origin_airport_id, destination_airport_id,
               departure_at, arrival_at, duration_min, terminal, gate, boarding_at, checkin_open_at, checkin_close_at,
               meal_service, notes, created_by)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          )
          .run(
            input.flight_number, input.airline, input.aircraft_id, input.origin_airport_id, input.destination_airport_id,
            times.departure_at, times.arrival_at, times.duration_min, input.terminal, input.gate,
            times.boarding_at, times.checkin_open_at, times.checkin_close_at, input.meal_service, input.notes ?? null, actor_id,
          );
        const new_id = Number(result.lastInsertRowid);
        write_children(db, new_id, input);
        init_flight_seats(db, new_id);
        write_audit_log(db, {
          actor_id,
          action: "flight.create",
          target_type: "flight",
          target_id: new_id,
          details: { flight_number: input.flight_number, departure_at: times.departure_at },
        });
        return new_id;
      })
      .immediate();
    res.status(201).json({ data: with_local_times(db, get_flight_detail(db, id)) });
  });

  router.put("/flights/:id", (req, res) => {
    const { id } = id_param.parse(req.params);
    const input = flight_schema.parse(req.body);
    const actor_id = (req.user as { id: number }).id;

    db.transaction(() => {
      const before = find_flight(db, id);
      if (!before) throw not_found_error("Flight Not Found");
      if (FROZEN.has(before.status)) throw conflict_error(`A ${title_case(before.status)} Flight Cannot Be Edited`);

      const times = resolve_input(db, input, { require_future: false });
      assert_number_free(db, input, times.departure_at, id);

      const aircraft_changed = before.aircraft_id !== input.aircraft_id;
      if (aircraft_changed) {
        const usage = flight_usage(db, id);
        if (usage.held > 0 || usage.booked > 0 || usage.active_tickets > 0) {
          throw conflict_error("The Aircraft Cannot Change Because Seats Are Held or Booked on This Flight");
        }
      }

      const prices_before = load_pricing(db, id).map((entry) => ({ class: entry.class, base_price: entry.base_price }));
      db.prepare(
        `UPDATE flight SET flight_number = ?, airline = ?, aircraft_id = ?, origin_airport_id = ?, destination_airport_id = ?,
           departure_at = ?, arrival_at = ?, duration_min = ?, terminal = ?, gate = ?, boarding_at = ?,
           checkin_open_at = ?, checkin_close_at = ?, meal_service = ?, notes = ? WHERE id = ?`,
      ).run(
        input.flight_number, input.airline, input.aircraft_id, input.origin_airport_id, input.destination_airport_id,
        times.departure_at, times.arrival_at, times.duration_min, input.terminal, input.gate,
        times.boarding_at, times.checkin_open_at, times.checkin_close_at, input.meal_service, input.notes ?? null, id,
      );
      write_children(db, id, input);
      if (aircraft_changed) {
        // no seat is held or booked, so the rows can be rebuilt from the new aircraft
        db.prepare("DELETE FROM seat_state WHERE flight_id = ?").run(id);
        drop_cached_seat_map(db, id);
        init_flight_seats(db, id);
      }
      write_audit_log(db, {
        actor_id,
        action: "flight.update",
        target_type: "flight",
        target_id: id,
        details: {
          before: summary(before),
          after: { flight_number: input.flight_number, departure_at: times.departure_at, aircraft_id: input.aircraft_id },
          aircraft_changed,
          prices_before,
        },
      });
    }).immediate();
    res.json({ data: with_local_times(db, get_flight_detail(db, id)) });
  });

  // delay, board, depart, arrive or cancel a flight. cancelling refunds every ticket.
  router.put("/flights/:id/status", (req, res) => {
    const { id } = id_param.parse(req.params);
    const change = status_change_schema.parse(req.body);
    change_flight_status(db, actor_id_of(req), id, change);
    res.json({ data: with_local_times(db, get_flight_detail(db, id)) });
  });

  // soft delete: the row stays for reports and old bookings, it only stops showing up.
  router.delete("/flights/:id", (req, res) => {
    const { id } = id_param.parse(req.params);
    const actor_id = (req.user as { id: number }).id;
    db.transaction(() => {
      const flight = find_flight(db, id);
      if (!flight) throw not_found_error("Flight Not Found");
      const usage = flight_usage(db, id);
      if (usage.active_tickets > 0 || usage.booked > 0) {
        throw conflict_error(`Flight ${flight.flight_number} Has ${usage.active_tickets} Active Ticket(s). Cancel the Flight Instead of Deleting It`);
      }
      db.prepare("UPDATE flight SET deleted_at = ? WHERE id = ?").run(new Date().toISOString(), id);
      drop_cached_seat_map(db, id);
      write_audit_log(db, { actor_id, action: "flight.delete", target_type: "flight", target_id: id, details: { flight_number: flight.flight_number } });
    }).immediate();
    res.json({ data: { deleted: true } });
  });

  return router;
}

function summary(flight: FlightRecord) {
  return { flight_number: flight.flight_number, departure_at: flight.departure_at, aircraft_id: flight.aircraft_id };
}
