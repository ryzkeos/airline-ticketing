import type { Db } from "../../infrastructure/database/connection.js";
import { upper_bound } from "../../shared/utils/array_utils.js";

export interface HoldEntry {
  flight_id: number;
  row: number;
  col: number;
  held_by: number;
  /** iso utc string */
  expires_at: string;
}

const by_expiry = (item: HoldEntry, target: string) =>
  item.expires_at < target ? -1 : item.expires_at > target ? 1 : 0;

/**
 * a queue array of holds, ordered by expiry time. the oldest hold is at the head.
 * new holds usually belong at the tail, but a hold that is renewed or made with an
 * earlier clock is inserted by binary search so the order is always kept.
 * an entry can be stale (the seat was released or booked meanwhile), so the caller
 * must check the database before acting on the head.
 */
export class HoldQueue {
  private items: HoldEntry[] = [];
  private head = 0;

  get size(): number {
    return this.items.length - this.head;
  }

  enqueue(entry: HoldEntry): void {
    const index = upper_bound(this.items, entry.expires_at, by_expiry, this.head);
    this.items.splice(index, 0, entry);
  }

  peek(): HoldEntry | undefined {
    return this.items[this.head];
  }

  dequeue(): HoldEntry | undefined {
    const entry = this.items[this.head];
    if (entry === undefined) return undefined;
    this.head += 1;
    // drop the consumed prefix now and then so the array does not grow forever
    if (this.head > 64 && this.head * 2 > this.items.length) {
      this.items = this.items.slice(this.head);
      this.head = 0;
    }
    return entry;
  }

  toArray(): HoldEntry[] {
    return this.items.slice(this.head);
  }

  clear(): void {
    this.items = [];
    this.head = 0;
  }
}

const queues = new WeakMap<Db, HoldQueue>();

/** the queue for a database connection. built from the stored holds on first use. */
export function get_hold_queue(db: Db): HoldQueue {
  let queue = queues.get(db);
  if (!queue) {
    queue = new HoldQueue();
    queues.set(db, queue);
    fill_hold_queue(db, queue);
  }
  return queue;
}

/** throw the queue away and rebuild it from the stored holds. used at server start. */
export function rebuild_hold_queue(db: Db): HoldQueue {
  const queue = get_hold_queue(db);
  queue.clear();
  fill_hold_queue(db, queue);
  return queue;
}

function fill_hold_queue(db: Db, queue: HoldQueue): void {
  const held = db
    .prepare(
      `SELECT flight_id, row, col, held_by, hold_expires_at AS expires_at
         FROM seat_state WHERE state = 'held' ORDER BY hold_expires_at, id`,
    )
    .all() as HoldEntry[];
  for (const entry of held) queue.enqueue(entry);
}
