import bcrypt from "bcryptjs";

// tests use a low cost so the suite stays fast.
const COST = process.env.NODE_ENV === "test" ? 4 : 10;

export function hash_password(password: string): Promise<string> {
  return bcrypt.hash(password, COST);
}

export function verify_password(password: string, hash: string): Promise<boolean> {
  return bcrypt.compare(password, hash);
}

// compared against when the email is unknown, so a login takes about the same time either way.
const DUMMY_HASH = bcrypt.hashSync("dummy-password-1", COST);

export function verify_against_dummy(password: string): Promise<boolean> {
  return bcrypt.compare(password, DUMMY_HASH);
}
