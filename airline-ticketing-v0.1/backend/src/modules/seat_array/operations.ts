import {
  conflict_error,
  forbidden_error,
  not_found_error,
  seat_unavailable_error,
  validation_error,
} from "../../core/errors/app_error.js";
import type { Db } from "../../infrastructure/database/connection.js";
import { get_hold_queue } from "./hold_queue.js";
import { peek_seat_map, rebuild_seat_map } from "./store.js";
import type { SeatCell, SeatRef } from "./types.js";

/**
 * every seat change in the system goes through the functions in this file.
 * rules that make a double booking impossible:
 *  1. each change runs inside one immediate transaction, so two changes never interleave.
 *  2. each update is conditional on the current state ("set held where available"),
 *     and a changed row count other than 1 aborts and rolls back the whole request.
 *  3. the array is rebuilt from the database after the commit, never patched by hand.
 */

export const DEFAULT_HOLD_MINUTES = 10;
export const MAX_SEATS_PER_REQUEST = 12;

const RELEASE_SQL = `UPDATE seat_state
                        SET state = 'available', hold_expires_at = NULL, held_by = NULL
                      WHERE flight_id = ? AND row = ? AND col = ?`;

function resolve_seats(db: Db, flight_id: number, refs: readonly SeatRef[]): SeatCell[] {
  if (refs.length === 0) throw validation_error("choose at least one seat");
  if (refs.length > MAX_SEATS_PER_REQUEST) {
    throw validation_error(`choose at most ${MAX_SEATS_PER_REQUEST} seats at a time`);
  }
  const map = peek_seat_map(db, flight_id);
  const seen = new Set<string>();
  const seats: SeatCell[] = [];
  for (const ref of refs) {
    if (!Number.isInteger(ref.row) || !Number.isInteger(ref.col)) {
      throw validation_error("seat row and column must be whole numbers");
    }
    const key = `${ref.row}:${ref.col}`;
    if (seen.has(key)) throw validation_error("the same seat was chosen twice");
    seen.add(key);
    const cell = map.grid[ref.row]?.[ref.col];
    if (!cell || cell.kind !== "seat") {
      throw not_found_error(`row ${ref.row} column ${ref.col} is not a seat on this flight`);
    }
    seats.push(cell);
  }
  return seats;
}

function run_change<T>(db: Db, flight_id: number, work: () => T): T {
  let result: T;
  try {
    result = db.transaction(work).immediate();
  } catch (error) {
    // the transaction rolled back. a refused change often means the array was behind
    // the database, so reload it before reporting the error.
    rebuild_seat_map(db, flight_id);
    throw error;
  }
  rebuild_seat_map(db, flight_id);
  return result;
}

function current_seat(db: Db, flight_id: number, seat: SeatRef) {
  return db
    .prepare(
      `SELECT state, held_by, hold_expires_at, seat_label FROM seat_state
        WHERE flight_id = ? AND row = ? AND col = ?`,
    )
    .get(flight_id, seat.row, seat.col) as
    | { state: string; held_by: number | null; hold_expires_at: string | null; seat_label: string }
    | undefined;
}

/**
 * release holds that ran out, oldest first, using the queue array.
 * returns how many seats were released. safe to call often.
 */
export function expire_holds(db: Db, now: Date = new Date()): number {
  const queue = get_hold_queue(db);
  const now_iso = now.toISOString();
  const first = queue.peek();
  if (!first || first.expires_at > now_iso) return 0;

  const release_expired = db.prepare(
    `UPDATE seat_state
        SET state = 'available', hold_expires_at = NULL, held_by = NULL
      WHERE flight_id = ? AND row = ? AND col = ?
        AND state = 'held' AND held_by = ? AND hold_expires_at = ?`,
  );
  const touched = new Set<number>();
  let released = 0;

  db.transaction(() => {
    for (let head = queue.peek(); head && head.expires_at <= now_iso; head = queue.peek()) {
      queue.dequeue();
      // a stale entry (seat already booked, released or held again) changes nothing
      const result = release_expired.run(head.flight_id, head.row, head.col, head.held_by, head.expires_at);
      if (result.changes === 1) {
        released += 1;
        touched.add(head.flight_id);
      }
    }
  }).immediate();

  for (const flight_id of touched) rebuild_seat_map(db, flight_id);
  return released;
}

/** run expire_holds every few seconds. returns a function that stops it. */
export function start_hold_sweeper(db: Db, interval_ms: number): () => void {
  const timer = setInterval(() => {
    try {
      expire_holds(db);
    } catch (error) {
      console.error("hold sweep failed", error);
    }
  }, interval_ms);
  timer.unref();
  return () => clearInterval(timer);
}

export interface HoldOptions {
  now?: Date;
  hold_minutes?: number;
}

/**
 * hold seats for a user. all seats are held or none are.
 * a user can hold the same seat again, which renews the timer.
 */
export function hold(
  db: Db,
  flight_id: number,
  refs: readonly SeatRef[],
  user_id: number,
  options: HoldOptions = {},
): SeatCell[] {
  const now = options.now ?? new Date();
  expire_holds(db, now);
  const seats = resolve_seats(db, flight_id, refs);
  const now_iso = now.toISOString();
  const expires_at = new Date(
    now.getTime() + (options.hold_minutes ?? DEFAULT_HOLD_MINUTES) * 60_000,
  ).toISOString();

  const take = db.prepare(
    `UPDATE seat_state
        SET state = 'held', hold_expires_at = ?, held_by = ?
      WHERE flight_id = ? AND row = ? AND col = ?
        AND (state = 'available'
             OR (state = 'held' AND (held_by = ? OR hold_expires_at <= ?)))`,
  );

  run_change(db, flight_id, () => {
    for (const seat of seats) {
      const result = take.run(expires_at, user_id, flight_id, seat.row, seat.col, user_id, now_iso);
      if (result.changes !== 1) {
        throw seat_unavailable_error(`seat ${seat.label} is not available`, { seat: seat.label });
      }
    }
  });

  const queue = get_hold_queue(db);
  for (const seat of seats) {
    queue.enqueue({ flight_id, row: seat.row, col: seat.col, held_by: user_id, expires_at });
  }
  const map = peek_seat_map(db, flight_id);
  return seats.map((seat) => ({ ...(map.grid[seat.row]?.[seat.col] as SeatCell) }));
}

export interface ReleaseOptions {
  /** the user giving up their own hold */
  user_id?: number;
  /** staff or system action. needed to release a booked seat or someone else's hold. */
  force?: boolean;
}

/**
 * make seats available again.
 * - a held seat can be released by the user who holds it, or with force.
 * - a booked seat (for example after a ticket is cancelled) needs force.
 * - an available seat is left as it is. a blocked seat must use unblock.
 */
export function release(
  db: Db,
  flight_id: number,
  refs: readonly SeatRef[],
  options: ReleaseOptions = {},
): number {
  const seats = resolve_seats(db, flight_id, refs);
  const free = db.prepare(RELEASE_SQL);

  return run_change(db, flight_id, () => {
    let released = 0;
    for (const seat of seats) {
      const stored = current_seat(db, flight_id, seat);
      if (!stored) throw not_found_error(`seat ${seat.label} not found`);
      if (stored.state === "available") continue;
      if (stored.state === "blocked") {
        throw conflict_error(`seat ${seat.label} is blocked, unblock it instead`);
      }
      if (stored.state === "held" && !options.force && stored.held_by !== options.user_id) {
        throw forbidden_error(`seat ${seat.label} is held by someone else`);
      }
      if (stored.state === "booked" && !options.force) {
        throw forbidden_error(`seat ${seat.label} is booked and can only be released by staff`);
      }
      free.run(flight_id, seat.row, seat.col);
      released += 1;
    }
    return released;
  });
}

/**
 * turn the seats a user holds into booked seats. every seat must be held by that
 * user and the hold must not have expired. all seats are booked or none are.
 */
export function book(
  db: Db,
  flight_id: number,
  refs: readonly SeatRef[],
  user_id: number,
  options: { now?: Date } = {},
): SeatCell[] {
  const now = options.now ?? new Date();
  const seats = resolve_seats(db, flight_id, refs);
  const now_iso = now.toISOString();

  const confirm = db.prepare(
    `UPDATE seat_state
        SET state = 'booked', hold_expires_at = NULL, held_by = NULL
      WHERE flight_id = ? AND row = ? AND col = ?
        AND state = 'held' AND held_by = ? AND hold_expires_at > ?`,
  );

  run_change(db, flight_id, () => {
    for (const seat of seats) {
      const result = confirm.run(flight_id, seat.row, seat.col, user_id, now_iso);
      if (result.changes !== 1) {
        throw seat_unavailable_error(
          `seat ${seat.label} is not held by you or the hold has expired`,
          { seat: seat.label },
        );
      }
    }
  });

  const map = peek_seat_map(db, flight_id);
  return seats.map((seat) => ({ ...(map.grid[seat.row]?.[seat.col] as SeatCell) }));
}

/** take seats out of sale. only available seats can be blocked. */
export function block(db: Db, flight_id: number, refs: readonly SeatRef[]): SeatCell[] {
  const seats = resolve_seats(db, flight_id, refs);
  const lock = db.prepare(
    `UPDATE seat_state SET state = 'blocked'
      WHERE flight_id = ? AND row = ? AND col = ? AND state = 'available'`,
  );
  run_change(db, flight_id, () => {
    for (const seat of seats) {
      if (lock.run(flight_id, seat.row, seat.col).changes !== 1) {
        throw conflict_error(`seat ${seat.label} cannot be blocked because it is not available`, {
          seat: seat.label,
        });
      }
    }
  });
  const map = peek_seat_map(db, flight_id);
  return seats.map((seat) => ({ ...(map.grid[seat.row]?.[seat.col] as SeatCell) }));
}

/** put blocked seats back on sale. */
export function unblock(db: Db, flight_id: number, refs: readonly SeatRef[]): SeatCell[] {
  const seats = resolve_seats(db, flight_id, refs);
  const open = db.prepare(
    `UPDATE seat_state SET state = 'available'
      WHERE flight_id = ? AND row = ? AND col = ? AND state = 'blocked'`,
  );
  run_change(db, flight_id, () => {
    for (const seat of seats) {
      if (open.run(flight_id, seat.row, seat.col).changes !== 1) {
        throw conflict_error(`seat ${seat.label} is not blocked`, { seat: seat.label });
      }
    }
  });
  const map = peek_seat_map(db, flight_id);
  return seats.map((seat) => ({ ...(map.grid[seat.row]?.[seat.col] as SeatCell) }));
}
