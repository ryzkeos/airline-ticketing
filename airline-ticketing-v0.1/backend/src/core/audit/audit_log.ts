import type { Db } from "../../infrastructure/database/connection.js";

export interface AuditEntry {
  /** null for system actions such as the seed script */
  actor_id: number | null;
  /** short dotted name, for example "user.promote" or "flight.cancel" */
  action: string;
  target_type: string;
  target_id: number | null;
  /** small object describing the change. stored as json text. */
  details?: Record<string, unknown>;
}

/** every admin action must call this. run it inside the same transaction as the change when there is one. */
export function write_audit_log(db: Db, entry: AuditEntry): void {
  db.prepare(
    `INSERT INTO audit_log (actor_id, action, target_type, target_id, details)
     VALUES (?, ?, ?, ?, ?)`,
  ).run(
    entry.actor_id,
    entry.action,
    entry.target_type,
    entry.target_id,
    entry.details ? JSON.stringify(entry.details) : null,
  );
}
