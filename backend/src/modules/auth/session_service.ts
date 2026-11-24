import crypto from "node:crypto";
import type { CookieOptions, Response } from "express";
import type { Environment } from "../../config/environment.js";
import type { Db } from "../../infrastructure/database/connection.js";
import { find_user_by_id, to_public_user, type PublicUser } from "./user_repository.js";

// the cookie holds a random token. only its hash is stored, so a copy of the
// database cannot be used to log in.
const hash_token = (token: string) => crypto.createHash("sha256").update(token).digest("hex");

export function create_session(db: Db, user_id: number, ttl_hours: number, now: Date = new Date()): string {
  const token = crypto.randomBytes(32).toString("base64url");
  const expires_at = new Date(now.getTime() + ttl_hours * 3_600_000).toISOString();
  db.prepare("INSERT INTO session (id, user_id, expires_at) VALUES (?, ?, ?)").run(
    hash_token(token),
    user_id,
    expires_at,
  );
  db.prepare("DELETE FROM session WHERE expires_at <= ?").run(now.toISOString());
  return token;
}

export interface ActiveSession {
  session_id: string;
  user: PublicUser;
}

export function find_active_session(db: Db, token: string, now: Date = new Date()): ActiveSession | undefined {
  const session_id = hash_token(token);
  const session = db
    .prepare("SELECT user_id FROM session WHERE id = ? AND expires_at > ?")
    .get(session_id, now.toISOString()) as { user_id: number } | undefined;
  if (!session) return undefined;
  const user = find_user_by_id(db, session.user_id);
  return user ? { session_id, user: to_public_user(user) } : undefined;
}

export function delete_session(db: Db, session_id: string): void {
  db.prepare("DELETE FROM session WHERE id = ?").run(session_id);
}

/** log a user out everywhere, optionally keeping the session that made the request. */
export function delete_user_sessions(db: Db, user_id: number, except_session_id?: string): void {
  db.prepare("DELETE FROM session WHERE user_id = ? AND id <> ?").run(user_id, except_session_id ?? "");
}

function cookie_options(env: Environment): CookieOptions {
  return {
    httpOnly: true,
    sameSite: "lax",
    // the project runs on http://localhost only, so the cookie cannot be marked secure.
    secure: false,
    path: "/",
    maxAge: env.SESSION_TTL_HOURS * 3_600_000,
  };
}

export function set_session_cookie(res: Response, env: Environment, token: string): void {
  res.cookie(env.COOKIE_NAME, token, cookie_options(env));
}

export function clear_session_cookie(res: Response, env: Environment): void {
  res.clearCookie(env.COOKIE_NAME, { ...cookie_options(env), maxAge: undefined });
}
