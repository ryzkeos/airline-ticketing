import request from "supertest";
import { create_app } from "../../src/app.js";
import { load_environment } from "../../src/config/environment.js";
import { open_database, type Db } from "../../src/infrastructure/database/connection.js";

export const SIGNUP = {
  first_name: "Ana",
  last_name: "Cruz",
  email: "ana@example.com",
  phone: "+63 917 123 4567",
  address: "12 Rizal St, Manila",
  password: "secret123",
};

export function make_app(overrides: Record<string, string> = {}) {
  const env = load_environment(overrides);
  const db: Db = open_database(":memory:");
  const app = create_app({ db, env });
  return { app, db, env };
}

/** a supertest agent that keeps cookies, already signed up and logged in. */
export async function signed_up_agent(
  ctx: ReturnType<typeof make_app>,
  overrides: Partial<typeof SIGNUP> = {},
) {
  const agent = request.agent(ctx.app);
  const res = await agent.post("/api/auth/signup").send({ ...SIGNUP, ...overrides });
  if (res.status !== 201) throw new Error(`signup failed: ${JSON.stringify(res.body)}`);
  return { agent, user: res.body.data as { id: number; email: string; role: string } };
}

export function set_role(db: Db, user_id: number, role: "admin" | "user") {
  db.prepare("UPDATE user SET role = ? WHERE id = ?").run(role, user_id);
}

/** a logged in admin. */
export async function admin_agent(ctx: ReturnType<typeof make_app>, email = "boss@example.com") {
  const result = await signed_up_agent(ctx, { email });
  set_role(ctx.db, result.user.id, "admin");
  return result;
}
