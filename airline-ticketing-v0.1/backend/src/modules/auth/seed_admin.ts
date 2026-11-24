import { write_audit_log } from "../../core/audit/audit_log.js";
import type { Environment } from "../../config/environment.js";
import type { Db } from "../../infrastructure/database/connection.js";
import { hash_password } from "./password.js";
import { find_user_by_email, insert_user } from "./user_repository.js";

/**
 * create the first admin from the SEED_ADMIN_* settings.
 * safe to run again: an existing account with that email is left as it is.
 */
export async function seed_admin(db: Db, env: Environment): Promise<"created" | "exists"> {
  const email = env.SEED_ADMIN_EMAIL.toLowerCase();
  if (find_user_by_email(db, email)) return "exists";

  const password_hash = await hash_password(env.SEED_ADMIN_PASSWORD);
  db.transaction(() => {
    const admin = insert_user(db, {
      first_name: env.SEED_ADMIN_FIRST_NAME,
      last_name: env.SEED_ADMIN_LAST_NAME,
      email,
      phone: "+630000000000",
      address: "Head Office",
      password_hash,
      role: "admin",
    });
    write_audit_log(db, {
      actor_id: null,
      action: "seed.admin_created",
      target_type: "user",
      target_id: admin.id,
      details: { email },
    });
  }).immediate();
  return "created";
}
