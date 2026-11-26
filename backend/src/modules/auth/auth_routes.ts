import express, { Router } from "express";
import { AppError, conflict_error } from "../../core/errors/app_error.js";
import type { AppContext } from "../../core/app_context.js";
import { require_auth } from "../../core/middleware/auth_middleware.js";
import { hash_password, verify_against_dummy, verify_password } from "./password.js";
import {
  clear_session_cookie,
  create_session,
  delete_session,
  delete_user_sessions,
  set_session_cookie,
} from "./session_service.js";
import {
  delete_avatar,
  find_avatar,
  find_user_by_email,
  find_user_by_id,
  image_type_of,
  insert_user,
  save_avatar,
  to_public_user,
  update_user_password,
  update_user_profile,
} from "./user_repository.js";
import {
  change_password_schema,
  login_schema,
  profile_schema,
  signup_schema,
} from "./validators.js";

export function create_auth_router(context: AppContext): Router {
  const { db, env } = context;
  const router = Router();

  // public: tells the frontend which draft features are switched on
  router.get("/features", (_req, res) => {
    res.json({ data: { password_reset: env.FEATURE_PASSWORD_RESET } });
  });

  // public
  router.post("/signup", async (req, res) => {
    const input = signup_schema.parse(req.body);
    if (find_user_by_email(db, input.email)) {
      throw conflict_error("An Account With This Email Already Exists");
    }
    const password_hash = await hash_password(input.password);
    // signup can only ever create a normal user. admins come from the seed script or a promotion.
    const user = insert_user(db, {
      first_name: input.first_name,
      last_name: input.last_name,
      email: input.email,
      phone: input.phone,
      address: input.address,
      password_hash,
      role: "user",
    });
    const token = create_session(db, user.id, env.SESSION_TTL_HOURS);
    set_session_cookie(res, env, token);
    res.status(201).json({ data: to_public_user(user) });
  });

  // public
  router.post("/login", async (req, res) => {
    const input = login_schema.parse(req.body);
    const user = find_user_by_email(db, input.email);
    const matches = user
      ? await verify_password(input.password, user.password_hash)
      : (await verify_against_dummy(input.password), false);
    if (!user || !matches) {
      // one message for both cases, so the response does not reveal which emails exist
      throw new AppError(401, "unauthenticated", "email or password is wrong");
    }
    // a fresh token on every login. an old cookie is never reused.
    if (req.session_id) delete_session(db, req.session_id);
    const token = create_session(db, user.id, env.SESSION_TTL_HOURS);
    set_session_cookie(res, env, token);
    res.json({ data: to_public_user(user) });
  });

  router.post("/logout", require_auth, (req, res) => {
    if (req.session_id) delete_session(db, req.session_id);
    clear_session_cookie(res, env);
    res.json({ data: { logged_out: true } });
  });

  router.get("/me", require_auth, (req, res) => {
    res.json({ data: req.user });
  });

  router.patch("/profile", require_auth, (req, res) => {
    const fields = profile_schema.parse(req.body);
    const updated = update_user_profile(db, (req.user as { id: number }).id, fields);
    res.json({ data: to_public_user(updated) });
  });

  // profile picture: the raw image bytes are the request body. png, jpeg or webp, 2 mb at most.
  const AVATAR_LIMIT = "2mb";
  router.put(
    "/avatar",
    require_auth,
    express.raw({ type: ["image/png", "image/jpeg", "image/webp"], limit: AVATAR_LIMIT }),
    (req, res) => {
      const user_id = (req.user as { id: number }).id;
      const bytes = Buffer.isBuffer(req.body) ? req.body : null;
      if (!bytes || bytes.length === 0) {
        throw new AppError(415, "validation_failed", "Send a Png, Jpeg or Webp Image", [{ field: "photo", message: "Must Be a Png, Jpeg or Webp Image" }]);
      }
      const kind = image_type_of(bytes);
      if (!kind || kind !== req.headers["content-type"]?.split(";")[0]?.trim()) {
        throw new AppError(400, "validation_failed", "The File Is Not a Real Image", [{ field: "photo", message: "Is Not a Real Png, Jpeg or Webp Image" }]);
      }
      save_avatar(db, user_id, kind, bytes);
      res.json({ data: to_public_user(find_user_by_id(db, user_id)!) });
    },
  );

  router.get("/avatar", require_auth, (req, res) => {
    const avatar = find_avatar(db, (req.user as { id: number }).id);
    if (!avatar) throw new AppError(404, "not_found", "No Profile Picture");
    res.setHeader("Content-Type", avatar.mime);
    res.setHeader("Cache-Control", "private, max-age=3600");
    res.send(avatar.data);
  });

  router.delete("/avatar", require_auth, (req, res) => {
    const user_id = (req.user as { id: number }).id;
    delete_avatar(db, user_id);
    res.json({ data: to_public_user(find_user_by_id(db, user_id)!) });
  });

  router.post("/change_password", require_auth, async (req, res) => {
    const input = change_password_schema.parse(req.body);
    const user_id = (req.user as { id: number }).id;
    const user = find_user_by_id(db, user_id);
    if (!user || !(await verify_password(input.current_password, user.password_hash))) {
      throw new AppError(400, "validation_failed", "current password is wrong", [
        { field: "current_password", message: "Is Wrong" },
      ]);
    }
    update_user_password(db, user_id, await hash_password(input.new_password));
    // other devices must log in again with the new password
    delete_user_sessions(db, user_id, req.session_id);
    res.json({ data: { changed: true } });
  });

  return router;
}
