import crypto from "node:crypto";
import { Router, type RequestHandler } from "express";
import type { AppContext } from "../../core/app_context.js";
import { AppError, feature_disabled_error } from "../../core/errors/app_error.js";
import { hash_password } from "./password.js";
import { delete_user_sessions } from "./session_service.js";
import { find_user_by_email, update_user_password } from "./user_repository.js";
import { reset_confirm_schema, reset_request_schema } from "./validators.js";

/**
 * PASSWORD RESET: DRAFT STUB. NOT SECURE. DO NOT TURN ON FOR REAL USERS.
 *
 * it exists so the table, routes and screens are in place and can be upgraded later.
 * it is behind FEATURE_PASSWORD_RESET, which is false by default, and every route
 * answers "feature_disabled" while the flag is off.
 *
 * known gaps, all on purpose for the draft:
 *  - there is no email. the reset token is returned in the api response, so anyone who
 *    knows an email address can reset that account. this is the worst gap.
 *  - the token is stored in plain text, not as a hash.
 *  - the request route confirms whether an email is registered.
 *  - there is no rate limit.
 *
 * to make it real: send the token by email only, store a hash of it, return the same
 * answer for known and unknown emails, add a rate limit, and tell the user by email
 * when a password changes.
 */
const TOKEN_TTL_MINUTES = 15;
const WARNING = "password reset is a draft and is NOT secure. do not use it with real accounts.";

export function create_password_reset_router(context: AppContext): Router {
  const { db, env } = context;
  const router = Router();

  const require_flag: RequestHandler = (_req, _res, next) => {
    if (!env.FEATURE_PASSWORD_RESET) return next(feature_disabled_error("password reset"));
    next();
  };
  router.use(require_flag);

  router.post("/request", (req, res) => {
    const { email } = reset_request_schema.parse(req.body);
    const user = find_user_by_email(db, email);
    if (!user) throw new AppError(404, "not_found", "no account with this email");

    const token = crypto.randomBytes(16).toString("hex");
    const expires_at = new Date(Date.now() + TOKEN_TTL_MINUTES * 60_000).toISOString();
    db.prepare("INSERT INTO password_reset (user_id, token, expires_at) VALUES (?, ?, ?)").run(
      user.id,
      token,
      expires_at,
    );
    res.json({ data: { insecure_demo_token: token, expires_at, warning: WARNING } });
  });

  router.post("/confirm", async (req, res) => {
    const input = reset_confirm_schema.parse(req.body);
    const row = db
      .prepare("SELECT id, user_id FROM password_reset WHERE token = ? AND used = 0 AND expires_at > ?")
      .get(input.token, new Date().toISOString()) as { id: number; user_id: number } | undefined;
    if (!row) throw new AppError(400, "validation_failed", "the reset token is wrong or expired");

    const password_hash = await hash_password(input.new_password);
    db.transaction(() => {
      update_user_password(db, row.user_id, password_hash);
      db.prepare("UPDATE password_reset SET used = 1 WHERE id = ?").run(row.id);
      delete_user_sessions(db, row.user_id);
    }).immediate();

    res.json({ data: { changed: true, warning: WARNING } });
  });

  return router;
}
