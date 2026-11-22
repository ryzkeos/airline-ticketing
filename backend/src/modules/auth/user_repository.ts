import type { Db } from "../../infrastructure/database/connection.js";
import type { UserRole } from "../../shared/constants/domain.js";

export interface UserRow {
  id: number;
  first_name: string;
  last_name: string;
  email: string;
  phone: string;
  address: string;
  password_hash: string;
  role: UserRole;
  created_at: string;
}

/** what the api may show. never includes the password hash. */
export type PublicUser = Omit<UserRow, "password_hash">;

export function to_public_user(row: UserRow): PublicUser {
  const { password_hash: _hidden, ...rest } = row;
  return rest;
}

export function find_user_by_email(db: Db, email: string): UserRow | undefined {
  return db.prepare("SELECT * FROM user WHERE email = ?").get(email) as UserRow | undefined;
}

export function find_user_by_id(db: Db, id: number): UserRow | undefined {
  return db.prepare("SELECT * FROM user WHERE id = ?").get(id) as UserRow | undefined;
}

export interface NewUser {
  first_name: string;
  last_name: string;
  email: string;
  phone: string;
  address: string;
  password_hash: string;
  role?: UserRole;
}

export function insert_user(db: Db, user: NewUser): UserRow {
  const result = db
    .prepare(
      `INSERT INTO user (first_name, last_name, email, phone, address, password_hash, role)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      user.first_name,
      user.last_name,
      user.email,
      user.phone,
      user.address,
      user.password_hash,
      user.role ?? "user",
    );
  return find_user_by_id(db, Number(result.lastInsertRowid)) as UserRow;
}

export function update_user_profile(
  db: Db,
  id: number,
  fields: Partial<Pick<UserRow, "first_name" | "last_name" | "phone" | "address">>,
): UserRow {
  const current = find_user_by_id(db, id) as UserRow;
  db.prepare("UPDATE user SET first_name = ?, last_name = ?, phone = ?, address = ? WHERE id = ?").run(
    fields.first_name ?? current.first_name,
    fields.last_name ?? current.last_name,
    fields.phone ?? current.phone,
    fields.address ?? current.address,
    id,
  );
  return find_user_by_id(db, id) as UserRow;
}

export function update_user_password(db: Db, id: number, password_hash: string): void {
  db.prepare("UPDATE user SET password_hash = ? WHERE id = ?").run(password_hash, id);
}

export function update_user_role(db: Db, id: number, role: UserRole): void {
  db.prepare("UPDATE user SET role = ? WHERE id = ?").run(role, id);
}
