import { beforeEach, describe, expect, it } from "vitest";
import { AppError } from "../src/core/errors/app_error.js";
import {
  block,
  book,
  count_available_by_class,
  expire_holds,
  find_adjacent,
  get_seat,
  get_seat_map,
  hold,
  init_flight_seats,
  rebuild_hold_queue,
  release,
  to_seat_map,
  unblock,
} from "../src/modules/seat_array/index.js";
import { get_hold_queue } from "../src/modules/seat_array/hold_queue.js";
import { create_world, type TestWorld } from "./helpers/fixtures.js";

let w: TestWorld;
const T0 = new Date("2027-02-01T10:00:00.000Z");
const minutes = (n: number) => new Date(T0.getTime() + n * 60_000);

// economy row 5 (index 4): A=col0 B=col1 aisle C=col3 D=col4 E=col5 F=col6 aisle G=col8 H=col9
const A5 = { row: 4, col: 0 };
const B5 = { row: 4, col: 1 };
const C5 = { row: 4, col: 3 };

function state_of(ref: { row: number; col: number }) {
  return get_seat(get_seat_map(w.db, w.flight_id, T0), ref.row, ref.col)!;
}

function stored_state(ref: { row: number; col: number }): string {
  return (
    w.db
      .prepare("SELECT state FROM seat_state WHERE flight_id = ? AND row = ? AND col = ?")
      .get(w.flight_id, ref.row, ref.col) as { state: string }
  ).state;
}

function expect_code(fn: () => unknown, code: string) {
  try {
    fn();
  } catch (error) {
    expect(error).toBeInstanceOf(AppError);
    expect((error as AppError).code).toBe(code);
    return;
  }
  throw new Error(`expected error ${code}`);
}

beforeEach(() => {
  w = create_world();
});

describe("seat rows", () => {
  it("creates one row per seat and is idempotent", () => {
    const count = (w.db.prepare("SELECT COUNT(*) AS n FROM seat_state").get() as { n: number }).n;
    expect(count).toBe(38);
    expect(init_flight_seats(w.db, w.flight_id)).toBe(0);
  });
});

describe("hold", () => {
  it("holds seats for 10 minutes and shows it in the array", () => {
    const held = hold(w.db, w.flight_id, [A5, B5], w.user_a, { now: T0 });
    expect(held.map((seat) => seat.label)).toEqual(["5A", "5B"]);
    const seat = state_of(A5);
    expect(seat.state).toBe("held");
    expect(seat.held_by).toBe(w.user_a);
    expect(seat.hold_expires_at).toBe(minutes(10).toISOString());
  });

  it("refuses a seat held by someone else and changes nothing (all or none)", () => {
    hold(w.db, w.flight_id, [B5], w.user_a, { now: T0 });
    expect_code(() => hold(w.db, w.flight_id, [A5, B5], w.user_b, { now: minutes(1) }), "seat_unavailable");
    expect(stored_state(A5)).toBe("available");
    expect(state_of(A5).state).toBe("available");
  });

  it("lets the same user hold again to renew the timer", () => {
    hold(w.db, w.flight_id, [A5], w.user_a, { now: T0 });
    hold(w.db, w.flight_id, [A5], w.user_a, { now: minutes(5) });
    expect(state_of(A5).hold_expires_at).toBe(minutes(15).toISOString());
  });

  it("rejects aisles, out of range cells, duplicates and empty requests", () => {
    expect_code(() => hold(w.db, w.flight_id, [{ row: 4, col: 2 }], w.user_a), "not_found");
    expect_code(() => hold(w.db, w.flight_id, [{ row: 99, col: 0 }], w.user_a), "not_found");
    expect_code(() => hold(w.db, w.flight_id, [A5, A5], w.user_a), "validation_failed");
    expect_code(() => hold(w.db, w.flight_id, [], w.user_a), "validation_failed");
    expect_code(() => hold(w.db, w.flight_id, [{ row: 1.5, col: 0 }], w.user_a), "validation_failed");
  });

  it("does not trust a stale array: the database decides", () => {
    get_seat_map(w.db, w.flight_id, T0); // array is loaded and cached
    w.db
      .prepare("UPDATE seat_state SET state = 'blocked' WHERE flight_id = ? AND row = 4 AND col = 0")
      .run(w.flight_id);
    expect(state_of(A5).state).toBe("available"); // cache is behind
    expect_code(() => hold(w.db, w.flight_id, [A5], w.user_a, { now: T0 }), "seat_unavailable");
    expect(state_of(A5).state).toBe("blocked"); // rebuilt from the database
  });
});

describe("expiry queue", () => {
  it("releases a held seat after 10 minutes", () => {
    hold(w.db, w.flight_id, [A5], w.user_a, { now: T0 });
    expect(expire_holds(w.db, minutes(9))).toBe(0);
    expect(state_of(A5).state).toBe("held");
    expect(expire_holds(w.db, minutes(10))).toBe(1);
    expect(stored_state(A5)).toBe("available");
    expect(get_seat(get_seat_map(w.db, w.flight_id, minutes(10)), 4, 0)!.state).toBe("available");
  });

  it("frees the seat for another user once the hold ran out", () => {
    hold(w.db, w.flight_id, [A5], w.user_a, { now: T0 });
    hold(w.db, w.flight_id, [A5], w.user_b, { now: minutes(11) });
    expect(state_of(A5).held_by).toBe(w.user_b);
  });

  it("keeps the queue ordered by expiry and skips stale entries", () => {
    hold(w.db, w.flight_id, [A5], w.user_a, { now: minutes(2) });
    hold(w.db, w.flight_id, [B5], w.user_b, { now: T0 });
    const queue = get_hold_queue(w.db);
    expect(queue.toArray().map((entry) => entry.col)).toEqual([1, 0]);

    release(w.db, w.flight_id, [B5], { user_id: w.user_b }); // entry for B5 is now stale
    expect(expire_holds(w.db, minutes(30))).toBe(1); // only A5 is really released
    expect(queue.size).toBe(0);
  });

  it("rebuilds the queue from stored holds", () => {
    hold(w.db, w.flight_id, [A5, B5], w.user_a, { now: T0 });
    const queue = rebuild_hold_queue(w.db);
    expect(queue.size).toBe(2);
  });
});

describe("book", () => {
  it("books seats held by the user and clears the hold", () => {
    hold(w.db, w.flight_id, [A5, B5], w.user_a, { now: T0 });
    book(w.db, w.flight_id, [A5, B5], w.user_a, { now: minutes(3) });
    const seat = state_of(A5);
    expect(seat.state).toBe("booked");
    expect(seat.held_by).toBeNull();
    expect(seat.hold_expires_at).toBeNull();
  });

  it("will not book seats that are not held, held by another user, or expired", () => {
    expect_code(() => book(w.db, w.flight_id, [A5], w.user_a, { now: T0 }), "seat_unavailable");
    hold(w.db, w.flight_id, [A5], w.user_a, { now: T0 });
    expect_code(() => book(w.db, w.flight_id, [A5], w.user_b, { now: minutes(1) }), "seat_unavailable");
    expect_code(() => book(w.db, w.flight_id, [A5], w.user_a, { now: minutes(10) }), "seat_unavailable");
  });

  it("books all or none", () => {
    hold(w.db, w.flight_id, [A5], w.user_a, { now: T0 });
    expect_code(() => book(w.db, w.flight_id, [A5, B5], w.user_a, { now: minutes(1) }), "seat_unavailable");
    expect(stored_state(A5)).toBe("held");
  });

  it("never lets a booked seat be held or booked again", () => {
    hold(w.db, w.flight_id, [A5], w.user_a, { now: T0 });
    book(w.db, w.flight_id, [A5], w.user_a, { now: minutes(1) });
    expect_code(() => hold(w.db, w.flight_id, [A5], w.user_b, { now: minutes(2) }), "seat_unavailable");
    expect_code(() => hold(w.db, w.flight_id, [A5], w.user_a, { now: minutes(2) }), "seat_unavailable");
    expect_code(() => book(w.db, w.flight_id, [A5], w.user_b, { now: minutes(2) }), "seat_unavailable");
  });
});

describe("release", () => {
  it("lets a user release their own hold but not someone else's", () => {
    hold(w.db, w.flight_id, [A5], w.user_a, { now: T0 });
    expect_code(() => release(w.db, w.flight_id, [A5], { user_id: w.user_b }), "forbidden");
    expect(release(w.db, w.flight_id, [A5], { user_id: w.user_a })).toBe(1);
    expect(state_of(A5).state).toBe("available");
  });

  it("needs force to release a booked seat, as when a ticket is cancelled", () => {
    hold(w.db, w.flight_id, [A5], w.user_a, { now: T0 });
    book(w.db, w.flight_id, [A5], w.user_a, { now: minutes(1) });
    expect_code(() => release(w.db, w.flight_id, [A5], { user_id: w.user_a }), "forbidden");
    expect(release(w.db, w.flight_id, [A5], { force: true })).toBe(1);
    expect(state_of(A5).state).toBe("available");
  });

  it("leaves available seats alone and points blocked seats to unblock", () => {
    expect(release(w.db, w.flight_id, [A5], { force: true })).toBe(0);
    block(w.db, w.flight_id, [A5]);
    expect_code(() => release(w.db, w.flight_id, [A5], { force: true }), "conflict");
  });
});

describe("block and unblock", () => {
  it("blocks only available seats and unblocks only blocked seats", () => {
    block(w.db, w.flight_id, [A5]);
    expect(state_of(A5).state).toBe("blocked");
    expect_code(() => hold(w.db, w.flight_id, [A5], w.user_a, { now: T0 }), "seat_unavailable");
    expect_code(() => block(w.db, w.flight_id, [A5]), "conflict");
    unblock(w.db, w.flight_id, [A5]);
    expect(state_of(A5).state).toBe("available");
    expect_code(() => unblock(w.db, w.flight_id, [A5]), "conflict");
  });

  it("will not block a held seat", () => {
    hold(w.db, w.flight_id, [A5], w.user_a, { now: T0 });
    expect_code(() => block(w.db, w.flight_id, [A5]), "conflict");
  });
});

describe("count_available_by_class", () => {
  it("counts every state per class", () => {
    hold(w.db, w.flight_id, [A5], w.user_a, { now: T0 });
    hold(w.db, w.flight_id, [B5], w.user_a, { now: T0 });
    book(w.db, w.flight_id, [B5], w.user_a, { now: minutes(1) });
    block(w.db, w.flight_id, [C5]);
    const counts = count_available_by_class(get_seat_map(w.db, w.flight_id, minutes(1)));
    expect(counts.economy).toEqual({ total: 16, available: 13, held: 1, booked: 1, blocked: 1 });
    expect(counts.first.total).toBe(4);
    expect(counts.business.total).toBe(4);
    expect(counts.premium_economy.total).toBe(14);
  });
});

describe("find_adjacent", () => {
  it("finds seats side by side from the front of the cabin", () => {
    const map = get_seat_map(w.db, w.flight_id, T0);
    expect(find_adjacent(map, 3, { class: "economy" })!.map((s) => s.label)).toEqual(["5C", "5D", "5E"]);
    expect(find_adjacent(map, 2, { class: "first" })!.map((s) => s.label)).toEqual(["1B", "1C"]);
  });

  it("does not span an aisle unless asked", () => {
    const map = get_seat_map(w.db, w.flight_id, T0);
    expect(find_adjacent(map, 5, { class: "economy" })).toBeNull();
    const across = find_adjacent(map, 5, { class: "economy", across_aisle: true })!;
    expect(across.map((s) => s.label)).toEqual(["5A", "5B", "5C", "5D", "5E"]);
  });

  it("skips taken seats and moves to the next row", () => {
    hold(w.db, w.flight_id, [{ row: 4, col: 4 }], w.user_a, { now: T0 }); // 5D
    block(w.db, w.flight_id, [{ row: 4, col: 1 }]); // 5B
    const map = get_seat_map(w.db, w.flight_id, T0);
    expect(find_adjacent(map, 2, { class: "economy" })!.map((s) => s.label)).toEqual(["5E", "5F"]);
    expect(find_adjacent(map, 4, { class: "economy" })!.map((s) => s.label)).toEqual(["6C", "6D", "6E", "6F"]);
  });

  it("returns null when nothing fits or the count is not valid", () => {
    const map = get_seat_map(w.db, w.flight_id, T0);
    expect(find_adjacent(map, 9, { class: "economy", across_aisle: true })).toBeNull();
    expect(find_adjacent(map, 0)).toBeNull();
  });

  it("returns copies, so callers cannot edit the array", () => {
    const map = get_seat_map(w.db, w.flight_id, T0);
    const found = find_adjacent(map, 1)!;
    found[0]!.state = "booked";
    expect(get_seat(map, found[0]!.row, found[0]!.col)!.state).toBe("available");
  });
});

describe("to_seat_map", () => {
  it("builds plain data and hides who holds a seat", () => {
    hold(w.db, w.flight_id, [A5], w.user_a, { now: T0 });
    const map = get_seat_map(w.db, w.flight_id, T0);

    const as_other = to_seat_map(map, { viewer_id: w.user_b });
    const cell = as_other.cells[4]![0]!;
    expect(cell).toMatchObject({ type: "seat", label: "5A", state: "held", held_by_me: false });
    expect(JSON.stringify(as_other)).not.toContain("held_by\"");
    expect(cell.hold_expires_at).toBeUndefined();

    const as_owner = to_seat_map(map, { viewer_id: w.user_a });
    expect(as_owner.cells[4]![0]).toMatchObject({ held_by_me: true, hold_expires_at: minutes(10).toISOString() });
    expect(as_owner.cells[4]![2]).toEqual({ type: "not_a_seat", row: 4, col: 2 });
    expect(as_owner.counts_by_class.economy.held).toBe(1);
  });

  it("adds passenger names only to booked seats when given", () => {
    hold(w.db, w.flight_id, [A5, B5], w.user_a, { now: T0 });
    book(w.db, w.flight_id, [A5], w.user_a, { now: minutes(1) });
    const map = get_seat_map(w.db, w.flight_id, minutes(1));
    const names = new Map([["5A", "Ana Cruz"], ["5B", "Ben Cruz"]]);
    const view = to_seat_map(map, { passenger_by_label: names });
    expect(view.cells[4]![0]!.passenger_name).toBe("Ana Cruz");
    expect(view.cells[4]![1]!.passenger_name).toBeUndefined(); // held, not booked
  });
});
