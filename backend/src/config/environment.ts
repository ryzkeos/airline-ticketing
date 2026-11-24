import { z } from "zod";

const bool_from_string = z
  .enum(["true", "false"])
  .default("false")
  .transform((value) => value === "true");

const environment_schema = z.object({
  PORT: z.coerce.number().int().positive().default(4002),
  HOST: z.string().min(1).default("0.0.0.0"),
  DATABASE_PATH: z.string().min(1).default("./data/airline_ticketing.sqlite"),
  FRONTEND_ORIGIN: z.string().min(1).default("http://localhost:6002"),
  COOKIE_NAME: z.string().min(1).default("airline_session"),
  SESSION_TTL_HOURS: z.coerce.number().positive().default(24),
  HOLD_MINUTES: z.coerce.number().positive().default(10),
  HOLD_SWEEP_SECONDS: z.coerce.number().positive().default(30),
  FEATURE_PASSWORD_RESET: bool_from_string,
  SEED_ADMIN_EMAIL: z.string().email().default("admin@example.com"),
  SEED_ADMIN_PASSWORD: z.string().min(8).default("change_me_admin_1"),
  SEED_ADMIN_FIRST_NAME: z.string().min(1).default("System"),
  SEED_ADMIN_LAST_NAME: z.string().min(1).default("Admin"),
  SEED_SAMPLE_PASSWORD: z.string().min(8).default("sample_pass_1"),
});

export type Environment = z.infer<typeof environment_schema>;

export function load_environment(
  source: Record<string, string | undefined> = process.env,
): Environment {
  const parsed = environment_schema.safeParse(source);
  if (!parsed.success) {
    const issues = parsed.error.issues
      .map((issue) => `${issue.path.join(".")}: ${issue.message}`)
      .join("; ");
    throw new Error(`invalid environment: ${issues}`);
  }
  return parsed.data;
}
