import { Router } from "express";
import type { AppContext } from "../../core/app_context.js";
import { write_audit_log } from "../../core/audit/audit_log.js";
import { conflict_error, not_found_error } from "../../core/errors/app_error.js";
import { find_user_by_id, to_public_user, update_user_role } from "./user_repository.js";
import { user_id_param_schema } from "./validators.js";

/** mounted under /api/admin, which already requires the admin role. */
export function create_admin_user_router(context: AppContext): Router {
  const { db } = context;
  const router = Router();

  router.post("/users/:id/promote", (req, res) => {
    const { id } = user_id_param_schema.parse(req.params);
    const actor_id = (req.user as { id: number }).id;

    db.transaction(() => {
      const target = find_user_by_id(db, id);
      if (!target) throw not_found_error("user not found");
      if (target.role === "admin") throw conflict_error("this user is already an admin");
      update_user_role(db, id, "admin");
      write_audit_log(db, {
        actor_id,
        action: "user.promote",
        target_type: "user",
        target_id: id,
        details: { from: "user", to: "admin", email: target.email },
      });
    }).immediate();

    res.json({ data: to_public_user(find_user_by_id(db, id)!) });
  });

  return router;
}
