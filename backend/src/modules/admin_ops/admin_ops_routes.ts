import { Router, type Response } from "express";
import { z } from "zod";
import type { AppContext } from "../../core/app_context.js";
import { write_audit_log } from "../../core/audit/audit_log.js";
import { conflict_error, not_found_error } from "../../core/errors/app_error.js";
import { cents_text, to_csv } from "../../shared/utils/csv_utils.js";
import { page_offset, page_query_schema, page_response } from "../../shared/utils/pagination.js";
import { find_ref } from "../flights/flight_search_routes.js";
import { block, count_available_by_class, get_seat_map, load_ticket_array, to_seat_map, unblock, MAX_SEATS_PER_REQUEST, type SeatRef } from "../seat_array/index.js";
import { title_case } from "../../shared/utils/text_utils.js";

type Db = AppContext["db"];

const id_param = z.object({ id: z.coerce.number().int().positive() });
const seats_body = z.object({ seats: z.array(z.string().trim().toUpperCase().min(2).max(5)).min(1).max(MAX_SEATS_PER_REQUEST) });
const LIVE = "('booked','checked_in','boarded','no_show')";

const send_csv = (res: Response, name: string, text: string) => {
  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", `attachment; filename="${name}"`);
  res.send(text);
};

function dashboard(db: Db, now: string) {
  const sum = (sql: string, ...params: unknown[]) => (db.prepare(sql).get(...params) as { n: number }).n;
  const paid = sum("SELECT COALESCE(SUM(amount), 0) AS n FROM payment WHERE status = 'paid'");
  const refunded = sum("SELECT COALESCE(SUM(amount), 0) AS n FROM payment WHERE status = 'refunded'");
  const by_status = (table: string) =>
    Object.fromEntries((db.prepare(`SELECT status, COUNT(*) AS n FROM ${table} ${table === "flight" ? "WHERE deleted_at IS NULL" : ""} GROUP BY status`).all() as { status: string; n: number }[]).map((row) => [row.status, row.n]));

  const upcoming = db
    .prepare(
      `SELECT f.id, f.flight_number, f.departure_at, f.status, o.code AS origin_code, d.code AS destination_code,
              (SELECT COUNT(*) FROM seat_state s WHERE s.flight_id = f.id) AS total_seats,
              (SELECT COUNT(*) FROM seat_state s WHERE s.flight_id = f.id AND s.state = 'booked') AS booked_seats,
              (SELECT COUNT(*) FROM seat_state s WHERE s.flight_id = f.id AND s.state = 'held') AS held_seats
         FROM flight f JOIN airport o ON o.id = f.origin_airport_id JOIN airport d ON d.id = f.destination_airport_id
        WHERE f.deleted_at IS NULL AND f.status IN ('scheduled','delayed','boarding') AND f.departure_at > ?
        ORDER BY f.departure_at LIMIT 8`,
    )
    .all(now);

  return {
    revenue: { paid, refunded, net: paid - refunded },
    tickets_sold: sum(`SELECT COUNT(*) AS n FROM ticket WHERE status IN ${LIVE}`),
    customers: sum("SELECT COUNT(*) AS n FROM user WHERE role = 'user'"),
    upcoming_flights: sum("SELECT COUNT(*) AS n FROM flight WHERE deleted_at IS NULL AND status IN ('scheduled','delayed','boarding') AND departure_at > ?", now),
    bookings_by_status: by_status("booking"),
    flights_by_status: by_status("flight"),
    occupancy: upcoming,
    top_routes: db
      .prepare(
        `SELECT o.code AS origin_code, d.code AS destination_code, COUNT(*) AS tickets
           FROM ticket t JOIN flight f ON f.id = t.flight_id
           JOIN airport o ON o.id = f.origin_airport_id JOIN airport d ON d.id = f.destination_airport_id
          WHERE t.status IN ${LIVE} GROUP BY f.origin_airport_id, f.destination_airport_id ORDER BY tickets DESC, o.code LIMIT 5`,
      )
      .all(),
    recent_bookings: db.prepare("SELECT id, pnr, contact_name, total, status, created_at FROM booking ORDER BY id DESC LIMIT 5").all(),
  };
}

/** every ticket of a flight with passenger and booking, seated tickets in seat order and infants last. */
function manifest_rows(db: Db, flight_id: number, status?: string) {
  const rows = db
    .prepare(
      `SELECT t.id, t.ticket_number, t.seat_label, t.class, t.status, t.fare, t.seat_fee, t.baggage_kg, t.boarding_group, t.checked_in_at,
              p.passenger_type, p.first_name, p.last_name, p.date_of_birth, p.nationality, p.id_type, p.id_number, p.meal_preference, p.special_assistance,
              b.id AS booking_id, b.pnr, b.contact_email, b.contact_phone
         FROM ticket t JOIN passenger p ON p.id = t.passenger_id JOIN booking b ON b.id = t.booking_id
        WHERE t.flight_id = ? ${status ? "AND t.status = ?" : ""}`,
    )
    .all(...(status ? [flight_id, status] : [flight_id])) as { id: number; seat_label: string | null }[];
  // seat order comes from the ticket array, which is sorted by seat number
  const order = new Map(load_ticket_array(db, flight_id).map((ticket, index) => [ticket.id, index]));
  const rank = (row: { id: number; seat_label: string | null }) => (row.seat_label === null ? Number.MAX_SAFE_INTEGER : (order.get(row.id) ?? Number.MAX_SAFE_INTEGER - 1));
  return rows.sort((a, b) => rank(a) - rank(b) || a.id - b.id);
}

function flight_or_404(db: Db, id: number) {
  const flight = db
    .prepare(
      `SELECT f.id, f.flight_number, f.airline, f.status, f.departure_at, f.arrival_at, o.code AS origin_code, d.code AS destination_code
         FROM flight f JOIN airport o ON o.id = f.origin_airport_id JOIN airport d ON d.id = f.destination_airport_id WHERE f.id = ? AND f.deleted_at IS NULL`,
    )
    .get(id) as { id: number; flight_number: string; status: string } | undefined;
  if (!flight) throw not_found_error("Flight Not Found");
  return flight;
}

/** operations for staff: dashboard, tickets, customers, seat blocking and exports. mounted under /api/admin. */
export function create_admin_ops_router(context: AppContext): Router {
  const { db } = context;
  const router = Router();
  const actor = (req: { user?: unknown }) => (req.user as { id: number }).id;

  router.get("/dashboard", (_req, res) => {
    res.json({ data: dashboard(db, new Date().toISOString()) });
  });

  // tickets of one flight, the seat map with passenger names, and counts
  router.get("/flights/:id/manifest", (req, res) => {
    const { id } = id_param.parse(req.params);
    const status = z.enum(["booked", "checked_in", "boarded", "no_show", "cancelled", "refunded"]).optional().parse(req.query.status);
    const flight = flight_or_404(db, id);
    const map = get_seat_map(db, id);
    const names = Object.fromEntries(load_ticket_array(db, id).map((ticket) => [ticket.seat_label, ticket.passenger_name]));
    res.json({
      data: {
        flight,
        tickets: manifest_rows(db, id, status),
        seat_map: to_seat_map(map),
        passenger_names: names,
        seats_by_class: count_available_by_class(map),
      },
    });
  });

  const change_blocks = (kind: "block" | "unblock") => (req: Parameters<Parameters<typeof router.post>[1]>[0], res: Response) => {
    const { id } = id_param.parse(req.params);
    const { seats } = seats_body.parse(req.body);
    const flight = flight_or_404(db, id);
    if (!["scheduled", "delayed", "boarding"].includes(flight.status)) throw conflict_error(`Seats Cannot Be Changed on a ${title_case(flight.status)} Flight`);
    const map = get_seat_map(db, id);
    const refs: SeatRef[] = seats.map((label) => {
      const ref = find_ref(map, label);
      if (!ref) throw not_found_error(`Seat ${label} Not Found`);
      return ref;
    });
    db.transaction(() => {
      if (kind === "block") block(db, id, refs);
      else unblock(db, id, refs);
      write_audit_log(db, { actor_id: actor(req), action: `seat.${kind}`, target_type: "flight", target_id: id, details: { seats } });
    }).immediate();
    res.json({ data: { [kind === "block" ? "blocked" : "unblocked"]: seats } });
  };
  router.post("/flights/:id/seats/block", change_blocks("block"));
  router.post("/flights/:id/seats/unblock", change_blocks("unblock"));

  // find a ticket or booking by ticket number, pnr or passenger name
  router.get("/tickets", (req, res) => {
    const q = z.string().trim().min(2).max(60).parse(req.query.q);
    const like = `%${q.replace(/[%_]/g, "")}%`;
    const rows = db
      .prepare(
        `SELECT t.id, t.ticket_number, t.status, t.seat_label, t.class, f.flight_number, f.departure_at, b.id AS booking_id, b.pnr,
                TRIM(p.first_name || ' ' || p.last_name) AS passenger_name
           FROM ticket t JOIN passenger p ON p.id = t.passenger_id JOIN booking b ON b.id = t.booking_id JOIN flight f ON f.id = t.flight_id
          WHERE t.ticket_number LIKE ? OR b.pnr LIKE ? OR p.first_name || ' ' || p.last_name LIKE ?
          ORDER BY f.departure_at, t.id LIMIT 50`,
      )
      .all(like, like, like);
    res.json({ data: rows });
  });

  // customers

  router.get("/customers", (req, res) => {
    const query = page_query_schema.extend({ q: z.string().trim().max(60).optional() }).parse(req.query);
    const like = `%${(query.q ?? "").replace(/[%_]/g, "")}%`;
    const where = "u.role = 'user' AND (u.email LIKE ? OR u.first_name || ' ' || u.last_name LIKE ?)";
    const total = (db.prepare(`SELECT COUNT(*) AS n FROM user u WHERE ${where}`).get(like, like) as { n: number }).n;
    const rows = db
      .prepare(
        `SELECT u.id, u.first_name, u.last_name, u.email, u.phone, u.created_at,
                (SELECT COUNT(*) FROM booking b WHERE b.user_id = u.id) AS booking_count,
                (SELECT COALESCE(SUM(CASE p.status WHEN 'paid' THEN p.amount WHEN 'refunded' THEN -p.amount ELSE 0 END), 0)
                   FROM payment p JOIN booking b ON b.id = p.booking_id WHERE b.user_id = u.id) AS net_spent
           FROM user u WHERE ${where} ORDER BY u.created_at DESC, u.id DESC LIMIT ? OFFSET ?`,
      )
      .all(like, like, query.page_size, page_offset(query));
    res.json(page_response(rows, query, total));
  });

  router.get("/customers/:id", (req, res) => {
    const { id } = id_param.parse(req.params);
    const customer = db.prepare("SELECT id, first_name, last_name, email, phone, address, role, created_at FROM user WHERE id = ?").get(id);
    if (!customer) throw not_found_error("Customer Not Found");
    const bookings = db.prepare("SELECT id, pnr, trip_type, total, status, created_at FROM booking WHERE user_id = ? ORDER BY id DESC").all(id);
    res.json({ data: { ...customer, bookings } });
  });

  // exports. cells that look like formulas are neutralised, see csv_utils.

  router.get("/export/bookings.csv", (_req, res) => {
    const rows = db
      .prepare(
        `SELECT b.pnr, b.status, b.trip_type, b.contact_name, b.contact_email, b.subtotal, b.taxes, b.fees, b.discount, b.total, b.promo_code, b.created_at,
                (SELECT COUNT(*) FROM passenger p WHERE p.booking_id = b.id) AS passengers
           FROM booking b ORDER BY b.id`,
      )
      .all() as Record<string, string | number | null>[];
    send_csv(
      res,
      "bookings.csv",
      to_csv(
        ["pnr", "status", "trip_type", "contact_name", "contact_email", "passengers", "subtotal", "taxes", "fees", "discount", "total", "promo_code", "created_at"],
        rows.map((r) => [r.pnr, r.status, r.trip_type, r.contact_name, r.contact_email, r.passengers, cents_text(r.subtotal as number), cents_text(r.taxes as number), cents_text(r.fees as number), cents_text(r.discount as number), cents_text(r.total as number), r.promo_code, r.created_at]),
      ),
    );
  });

  router.get("/export/customers.csv", (_req, res) => {
    const rows = db.prepare("SELECT first_name, last_name, email, phone, created_at FROM user WHERE role = 'user' ORDER BY id").all() as Record<string, string>[];
    send_csv(res, "customers.csv", to_csv(["first_name", "last_name", "email", "phone", "created_at"], rows.map((r) => [r.first_name, r.last_name, r.email, r.phone, r.created_at])));
  });

  router.get("/flights/:id/manifest.csv", (req, res) => {
    const { id } = id_param.parse(req.params);
    const flight = flight_or_404(db, id);
    const rows = manifest_rows(db, id) as unknown as Record<string, string | number | null>[];
    send_csv(
      res,
      `manifest_${flight.flight_number}.csv`,
      to_csv(
        ["seat", "ticket_number", "pnr", "passenger", "type", "class", "status", "baggage_kg", "boarding_group", "meal", "assistance", "contact_email", "contact_phone"],
        rows.map((r) => [r.seat_label, r.ticket_number, r.pnr, `${r.first_name} ${r.last_name}`, r.passenger_type, r.class, r.status, r.baggage_kg, r.boarding_group, r.meal_preference, r.special_assistance, r.contact_email, r.contact_phone]),
      ),
    );
  });

  return router;
}
