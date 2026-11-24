import { Router } from "express";
import { z } from "zod";
import type { AppContext } from "../../core/app_context.js";
import { conflict_error, not_found_error, validation_error } from "../../core/errors/app_error.js";
import { SEAT_CLASSES, type SeatClass } from "../../shared/constants/domain.js";
import { local_to_utc } from "../../shared/utils/time_utils.js";
import { flights_departing_between, load_sorted_flights } from "../flight_search/flight_array.js";
import {
  DEFAULT_HOLD_MINUTES,
  MAX_SEATS_PER_REQUEST,
  count_available_by_class,
  get_seat_map,
  hold,
  release,
  to_seat_map,
  type SeatMap,
  type SeatRef,
} from "../seat_array/index.js";
import { get_flight_detail, load_pricing } from "./flight_service.js";
import { make_seat_fee } from "./seat_pricing.js";

type Db = AppContext["db"];

/** flights passengers can still book. boarding, departed, arrived and cancelled flights are closed. */
export const BOOKABLE_STATUSES = ["scheduled", "delayed"];

const search_query = z.object({
  origin: z.string().trim().toUpperCase().regex(/^[A-Z]{3}$/, "use a 3 letter airport code"),
  destination: z.string().trim().toUpperCase().regex(/^[A-Z]{3}$/, "use a 3 letter airport code"),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "use the form 2027-03-01"),
  // flexible dates: also show flights this many days before and after
  flex: z.coerce.number().int().min(0).max(3).default(0),
  seat_class: z.enum(SEAT_CLASSES).optional(),
  passengers: z.coerce.number().int().min(1).max(MAX_SEATS_PER_REQUEST).default(1),
  max_price: z.coerce.number().int().min(0).optional(),
  sort: z.enum(["departure", "price", "duration"]).default("departure"),
});

const id_param = z.object({ id: z.coerce.number().int().positive() });
const seats_body = z.object({ seats: z.array(z.string().trim().toUpperCase().min(2).max(5)).max(MAX_SEATS_PER_REQUEST) });

const add_days = (date: string, days: number) => new Date(new Date(`${date}T00:00:00.000Z`).getTime() + days * 86_400_000).toISOString().slice(0, 10);

/** the seat in the array for a label like "12A", or undefined. */
export function find_ref(map: SeatMap, label: string): SeatRef | undefined {
  for (const row of map.grid) {
    for (const cell of row) if (cell.kind === "seat" && cell.label === label) return { row: cell.row, col: cell.col };
  }
  return undefined;
}

function bookable_flight(db: Db, id: number) {
  const flight = db.prepare("SELECT id, status, departure_at FROM flight WHERE id = ? AND deleted_at IS NULL").get(id) as
    | { id: number; status: string; departure_at: string }
    | undefined;
  if (!flight) throw not_found_error("Flight Not Found");
  if (!BOOKABLE_STATUSES.includes(flight.status) || flight.departure_at <= new Date().toISOString()) {
    throw conflict_error("This Flight Is No Longer Open for Booking");
  }
  return flight;
}

/** a flight as passengers see it. no usage counts and no staff fields. */
function public_flight(db: Db, id: number) {
  const { usage: _usage, created_by: _created_by, deleted_at: _deleted_at, ...rest } = get_flight_detail(db, id);
  return rest;
}

/** any logged in user. mounted under /api/flights. */
export function create_flight_search_router(context: AppContext): Router {
  const { db } = context;
  const router = Router();

  router.get("/search", (req, res) => {
    const query = search_query.parse(req.query);
    const airports = db.prepare("SELECT id, code, timezone FROM airport WHERE code IN (?, ?)").all(query.origin, query.destination) as {
      id: number;
      code: string;
      timezone: string;
    }[];
    const origin = airports.find((airport) => airport.code === query.origin);
    const destination = airports.find((airport) => airport.code === query.destination);
    if (!origin || !destination) throw not_found_error("Airport Not Found");
    if (origin.id === destination.id) throw validation_error("Some Fields Are Missing or Invalid", [{ field: "destination", message: "Must Be Different From the Origin" }]);

    // the date is a day at the origin airport, so the range starts at local midnight there
    const from = local_to_utc(`${add_days(query.date, -query.flex)}T00:00`, origin.timezone);
    const to = local_to_utc(`${add_days(query.date, query.flex + 1)}T00:00`, origin.timezone);
    if (!from || !to) throw validation_error("Some Fields Are Missing or Invalid", [{ field: "date", message: "Is Not a Real Date" }]);

    const now = new Date().toISOString();
    // binary search finds the departure window, the filters below only look at that slice
    const window = flights_departing_between(load_sorted_flights(db), from.toISOString(), to.toISOString());
    const results = [];
    for (const flight of window) {
      if (flight.origin_airport_id !== origin.id || flight.destination_airport_id !== destination.id) continue;
      if (!BOOKABLE_STATUSES.includes(flight.status) || flight.departure_at <= now) continue;

      const counts = count_available_by_class(get_seat_map(db, flight.id));
      const prices = load_pricing(db, flight.id);
      const offers = prices
        .map((entry) => ({ ...entry, available: counts[entry.class].available }))
        .filter((entry) => entry.available >= query.passengers && (!query.seat_class || entry.class === query.seat_class));
      if (offers.length === 0) continue;
      const from_price = Math.min(...offers.map((offer) => offer.base_price));
      if (query.max_price !== undefined && from_price > query.max_price) continue;

      results.push({
        ...flight,
        origin: { id: origin.id, code: origin.code, timezone: origin.timezone },
        destination: { id: destination.id, code: destination.code, timezone: destination.timezone },
        from_price,
        offers: offers.map((offer) => ({ class: offer.class, base_price: offer.base_price, available: offer.available, is_refundable: offer.is_refundable })),
        seats_left: Object.fromEntries(SEAT_CLASSES.map((seat_class) => [seat_class, counts[seat_class].available])) as Record<SeatClass, number>,
      });
    }

    if (query.sort === "price") results.sort((a, b) => a.from_price - b.from_price || a.departure_at.localeCompare(b.departure_at));
    if (query.sort === "duration") results.sort((a, b) => a.duration_min - b.duration_min || a.departure_at.localeCompare(b.departure_at));
    res.json({ data: results, meta: { total: results.length } });
  });

  router.get("/:id", (req, res) => {
    const { id } = id_param.parse(req.params);
    res.json({ data: public_flight(db, id) });
  });

  // the seat map with the viewer's own holds marked, and the extra fee of every seat.
  router.get("/:id/seats", (req, res) => {
    const { id } = id_param.parse(req.params);
    const viewer_id = (req.user as { id: number }).id;
    const flight = db.prepare("SELECT id FROM flight WHERE id = ? AND deleted_at IS NULL").get(id);
    if (!flight) throw not_found_error("Flight Not Found");
    const map = get_seat_map(db, id);
    const fee_for = make_seat_fee(db, id);
    const seat_fees: Record<string, number> = {};
    const mine: { label: string; hold_expires_at: string }[] = [];
    for (const row of map.grid) {
      for (const cell of row) {
        if (cell.kind !== "seat") continue;
        seat_fees[cell.label] = fee_for(cell);
        if (cell.state === "held" && cell.held_by === viewer_id && cell.hold_expires_at) mine.push({ label: cell.label, hold_expires_at: cell.hold_expires_at });
      }
    }
    res.json({
      data: {
        seat_map: to_seat_map(map, { viewer_id }),
        seat_fees,
        base_prices: Object.fromEntries(load_pricing(db, id).map((entry) => [entry.class, entry.base_price])),
        my_holds: mine,
        hold_minutes: DEFAULT_HOLD_MINUTES,
      },
    });
  });

  // sets the viewer's held seats on this flight to exactly the list. all or none.
  router.post("/:id/seats/hold", (req, res) => {
    const { id } = id_param.parse(req.params);
    const { seats } = seats_body.parse(req.body);
    const user_id = (req.user as { id: number }).id;
    bookable_flight(db, id);
    const map = get_seat_map(db, id);

    const wanted = [...new Set(seats)];
    const refs: SeatRef[] = [];
    for (const label of wanted) {
      const ref = find_ref(map, label);
      if (!ref) throw not_found_error(`Seat ${label} Not Found`);
      refs.push(ref);
    }

    db.transaction(() => {
      if (refs.length > 0) hold(db, id, refs, user_id);
      // let go of anything the user held before that is not in the new list
      const keep = new Set(wanted);
      const old: SeatRef[] = [];
      for (const row of map.grid) {
        for (const cell of row) if (cell.kind === "seat" && cell.state === "held" && cell.held_by === user_id && !keep.has(cell.label)) old.push({ row: cell.row, col: cell.col });
      }
      if (old.length > 0) release(db, id, old, { user_id });
    }).immediate();

    const fresh = get_seat_map(db, id);
    const fee_for = make_seat_fee(db, id);
    const held = wanted.map((label) => {
      const ref = find_ref(fresh, label) as SeatRef;
      const cell = fresh.grid[ref.row]![ref.col]!;
      return cell.kind === "seat" ? { label, class: cell.class, fee: fee_for(cell), hold_expires_at: cell.hold_expires_at } : null;
    });
    res.json({ data: { held } });
  });

  router.post("/:id/seats/release", (req, res) => {
    const { id } = id_param.parse(req.params);
    const user_id = (req.user as { id: number }).id;
    const map = get_seat_map(db, id);
    const refs: SeatRef[] = [];
    for (const row of map.grid) {
      for (const cell of row) if (cell.kind === "seat" && cell.state === "held" && cell.held_by === user_id) refs.push({ row: cell.row, col: cell.col });
    }
    const released = refs.length > 0 ? release(db, id, refs, { user_id }) : 0;
    res.json({ data: { released } });
  });

  return router;
}
