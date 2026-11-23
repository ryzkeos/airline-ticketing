import { Router } from "express";
import { z } from "zod";
import type { AppContext } from "../../core/app_context.js";
import { write_audit_log } from "../../core/audit/audit_log.js";
import { conflict_error, not_found_error } from "../../core/errors/app_error.js";
import { AMOUNT_TYPES, TAX_FEE_APPLIES_TO, TAX_FEE_CATEGORIES } from "../../shared/constants/domain.js";
import { clean_text } from "../../shared/utils/text_utils.js";

type Db = AppContext["db"];

const id_param = z.object({ id: z.coerce.number().int().positive() });
const date_only = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "use the form 2027-03-01");

/** percent values are whole numbers from 0 to 100. fixed values are whole cents. */
function check_value(value: { type: string; value: number }, ctx: z.RefinementCtx, minimum: number) {
  if (value.value < minimum) ctx.addIssue({ code: "custom", path: ["value"], message: `must be at least ${minimum}` });
  if (value.type === "percent" && value.value > 100) ctx.addIssue({ code: "custom", path: ["value"], message: "a percent cannot be more than 100" });
}

export const tax_fee_schema = z
  .object({
    name: clean_text(60),
    category: z.enum(TAX_FEE_CATEGORIES),
    type: z.enum(AMOUNT_TYPES),
    value: z.number().int("must be a whole number").max(100_000_000),
    applies_to: z.enum(TAX_FEE_APPLIES_TO),
  })
  .superRefine((input, ctx) => check_value(input, ctx, 0));

export const promo_schema = z
  .object({
    code: z
      .string()
      .transform((value) => value.trim().toUpperCase())
      .pipe(z.string().regex(/^[A-Z0-9_-]{3,20}$/, "use 3 to 20 letters, numbers, dashes or underscores")),
    discount_type: z.enum(AMOUNT_TYPES),
    value: z.number().int("must be a whole number").max(100_000_000),
    valid_from: date_only,
    valid_to: date_only,
    max_uses: z.number().int().min(1).max(1_000_000),
  })
  .superRefine((input, ctx) => {
    check_value({ type: input.discount_type, value: input.value }, ctx, 1);
    if (input.valid_to < input.valid_from) ctx.addIssue({ code: "custom", path: ["valid_to"], message: "must not be before the start date" });
  });

/** a promo covers whole days, utc. */
const day_start = (date: string) => `${date}T00:00:00.000Z`;
const day_end = (date: string) => `${date}T23:59:59.000Z`;

interface PromoRow {
  id: number;
  code: string;
  discount_type: string;
  value: number;
  valid_from: string;
  valid_to: string;
  max_uses: number;
  used_count: number;
}

const present_promo = (row: PromoRow) => ({ ...row, valid_from: row.valid_from.slice(0, 10), valid_to: row.valid_to.slice(0, 10) });
const find_promo = (db: Db, id: number) => db.prepare("SELECT * FROM promo_code WHERE id = ?").get(id) as PromoRow | undefined;
const find_tax = (db: Db, id: number) => db.prepare("SELECT * FROM tax_fee_config WHERE id = ?").get(id);

/** mounted under /api/admin, which already requires the admin role. */
export function create_admin_pricing_settings_router(context: AppContext): Router {
  const { db } = context;
  const router = Router();
  const actor = (req: { user?: unknown }) => (req.user as { id: number }).id;

  // taxes and fees

  router.get("/tax_fees", (_req, res) => {
    res.json({ data: db.prepare("SELECT * FROM tax_fee_config ORDER BY category, name").all() });
  });

  router.post("/tax_fees", (req, res) => {
    const input = tax_fee_schema.parse(req.body);
    const id = db
      .transaction(() => {
        if (db.prepare("SELECT 1 FROM tax_fee_config WHERE name = ?").get(input.name)) throw conflict_error(`${input.name} already exists`);
        const result = db
          .prepare("INSERT INTO tax_fee_config (name, category, type, value, applies_to) VALUES (?, ?, ?, ?, ?)")
          .run(input.name, input.category, input.type, input.value, input.applies_to);
        const new_id = Number(result.lastInsertRowid);
        write_audit_log(db, { actor_id: actor(req), action: "tax_fee.create", target_type: "tax_fee_config", target_id: new_id, details: input });
        return new_id;
      })
      .immediate();
    res.status(201).json({ data: find_tax(db, id) });
  });

  router.put("/tax_fees/:id", (req, res) => {
    const { id } = id_param.parse(req.params);
    const input = tax_fee_schema.parse(req.body);
    db.transaction(() => {
      const before = find_tax(db, id);
      if (!before) throw not_found_error("tax or fee not found");
      if (db.prepare("SELECT 1 FROM tax_fee_config WHERE name = ? AND id <> ?").get(input.name, id)) throw conflict_error(`${input.name} already exists`);
      db.prepare("UPDATE tax_fee_config SET name = ?, category = ?, type = ?, value = ?, applies_to = ? WHERE id = ?").run(
        input.name, input.category, input.type, input.value, input.applies_to, id,
      );
      write_audit_log(db, { actor_id: actor(req), action: "tax_fee.update", target_type: "tax_fee_config", target_id: id, details: { before, after: input } });
    }).immediate();
    res.json({ data: find_tax(db, id) });
  });

  // existing bookings keep their own stored totals, so deleting a rule never changes them.
  router.delete("/tax_fees/:id", (req, res) => {
    const { id } = id_param.parse(req.params);
    db.transaction(() => {
      const before = find_tax(db, id) as { name: string } | undefined;
      if (!before) throw not_found_error("tax or fee not found");
      db.prepare("DELETE FROM tax_fee_config WHERE id = ?").run(id);
      write_audit_log(db, { actor_id: actor(req), action: "tax_fee.delete", target_type: "tax_fee_config", target_id: id, details: { name: before.name } });
    }).immediate();
    res.json({ data: { deleted: true } });
  });

  // promo codes

  router.get("/promo_codes", (_req, res) => {
    const rows = db.prepare("SELECT * FROM promo_code ORDER BY valid_to DESC, code").all() as PromoRow[];
    res.json({ data: rows.map(present_promo) });
  });

  router.post("/promo_codes", (req, res) => {
    const input = promo_schema.parse(req.body);
    const id = db
      .transaction(() => {
        if (db.prepare("SELECT 1 FROM promo_code WHERE code = ?").get(input.code)) throw conflict_error(`code ${input.code} already exists`);
        const result = db
          .prepare("INSERT INTO promo_code (code, discount_type, value, valid_from, valid_to, max_uses) VALUES (?, ?, ?, ?, ?, ?)")
          .run(input.code, input.discount_type, input.value, day_start(input.valid_from), day_end(input.valid_to), input.max_uses);
        const new_id = Number(result.lastInsertRowid);
        write_audit_log(db, { actor_id: actor(req), action: "promo.create", target_type: "promo_code", target_id: new_id, details: input });
        return new_id;
      })
      .immediate();
    res.status(201).json({ data: present_promo(find_promo(db, id) as PromoRow) });
  });

  router.put("/promo_codes/:id", (req, res) => {
    const { id } = id_param.parse(req.params);
    const input = promo_schema.parse(req.body);
    db.transaction(() => {
      const before = find_promo(db, id);
      if (!before) throw not_found_error("promo code not found");
      if (db.prepare("SELECT 1 FROM promo_code WHERE code = ? AND id <> ?").get(input.code, id)) throw conflict_error(`code ${input.code} already exists`);
      if (input.max_uses < before.used_count) throw conflict_error(`max uses cannot be below the ${before.used_count} uses so far`);
      db.prepare("UPDATE promo_code SET code = ?, discount_type = ?, value = ?, valid_from = ?, valid_to = ?, max_uses = ? WHERE id = ?").run(
        input.code, input.discount_type, input.value, day_start(input.valid_from), day_end(input.valid_to), input.max_uses, id,
      );
      write_audit_log(db, { actor_id: actor(req), action: "promo.update", target_type: "promo_code", target_id: id, details: { before: present_promo(before), after: input } });
    }).immediate();
    res.json({ data: present_promo(find_promo(db, id) as PromoRow) });
  });

  router.delete("/promo_codes/:id", (req, res) => {
    const { id } = id_param.parse(req.params);
    db.transaction(() => {
      const before = find_promo(db, id);
      if (!before) throw not_found_error("promo code not found");
      if (before.used_count > 0) throw conflict_error(`code ${before.code} was used ${before.used_count} time(s) and cannot be deleted`);
      db.prepare("DELETE FROM promo_code WHERE id = ?").run(id);
      write_audit_log(db, { actor_id: actor(req), action: "promo.delete", target_type: "promo_code", target_id: id, details: { code: before.code } });
    }).immediate();
    res.json({ data: { deleted: true } });
  });

  return router;
}
