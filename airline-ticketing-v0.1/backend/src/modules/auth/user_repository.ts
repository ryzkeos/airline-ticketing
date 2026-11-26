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
  /** when the profile picture last changed, null when there is none. used to refresh cached images. */
  avatar_version?: string | null;
}

const AVATAR_VERSION = "(SELECT updated_at FROM user_avatar WHERE user_id = user.id) AS avatar_version";

/** what the api may show. never includes the password hash. */
export type PublicUser = Omit<UserRow, "password_hash">;

export function to_public_user(row: UserRow): PublicUser {
  const { password_hash: _hidden, ...rest } = row;
  return { ...rest, avatar_version: rest.avatar_version ?? null };
}

export function find_user_by_email(db: Db, email: string): UserRow | undefined {
  return db.prepare(`SELECT user.*, ${AVATAR_VERSION} FROM user WHERE email = ?`).get(email) as UserRow | undefined;
}

export function find_user_by_id(db: Db, id: number): UserRow | undefined {
  return db.prepare(`SELECT user.*, ${AVATAR_VERSION} FROM user WHERE id = ?`).get(id) as UserRow | undefined;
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

export type AvatarMime = "image/png" | "image/jpeg" | "image/webp";

/** the first bytes of the file must match the type it claims, so a renamed file is refused. */
export function image_type_of(bytes: Buffer): AvatarMime | null {
  if (bytes.length >= 8 && bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "image/png";
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "image/jpeg";
  if (bytes.length >= 12 && bytes.subarray(0, 4).toString("ascii") === "RIFF" && bytes.subarray(8, 12).toString("ascii") === "WEBP") return "image/webp";
  return null;
}

export function save_avatar(db: Db, user_id: number, mime: AvatarMime, data: Buffer): void {
  db.prepare(
    `INSERT INTO user_avatar (user_id, mime, data, updated_at) VALUES (?, ?, ?, strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
     ON CONFLICT(user_id) DO UPDATE SET mime = excluded.mime, data = excluded.data, updated_at = excluded.updated_at`,
  ).run(user_id, mime, data);
}

export function find_avatar(db: Db, user_id: number): { mime: AvatarMime; data: Buffer } | undefined {
  return db.prepare("SELECT mime, data FROM user_avatar WHERE user_id = ?").get(user_id) as { mime: AvatarMime; data: Buffer } | undefined;
}

export function delete_avatar(db: Db, user_id: number): void {
  db.prepare("DELETE FROM user_avatar WHERE user_id = ?").run(user_id);
}
