import { describe, expect, it } from "vitest";
import { admin_agent, make_app, signed_up_agent } from "./helpers/app_helper.js";

const TAX = { name: "VAT", category: "tax", type: "percent", value: 12, applies_to: "fare" };
const PROMO = { code: " welcome10 ", discount_type: "percent", value: 10, valid_from: "2099-01-01", valid_to: "2099-12-31", max_uses: 100 };

describe("tax and fee settings", () => {
  it("creates, lists, updates and deletes, with audit entries", async () => {
    const ctx = make_app();
    const { agent } = await admin_agent(ctx);
    const created = await agent.post("/api/admin/tax_fees").send(TAX);
    expect(created.status).toBe(201);
    const id = created.body.data.id;
    expect((await agent.get("/api/admin/tax_fees")).body.data).toHaveLength(1);
    const updated = await agent.put(`/api/admin/tax_fees/${id}`).send({ ...TAX, value: 15 });
    expect(updated.body.data.value).toBe(15);
    expect((await agent.delete(`/api/admin/tax_fees/${id}`)).status).toBe(200);
    const actions = ctx.db.prepare("SELECT action FROM audit_log WHERE target_type = 'tax_fee_config' ORDER BY id").all();
    expect(actions).toEqual([{ action: "tax_fee.create" }, { action: "tax_fee.update" }, { action: "tax_fee.delete" }]);
  });

  it("refuses a percent over 100 and a duplicate name", async () => {
    const { agent } = await admin_agent(make_app());
    expect((await agent.post("/api/admin/tax_fees").send({ ...TAX, value: 101 })).status).toBe(400);
    await agent.post("/api/admin/tax_fees").send(TAX);
    expect((await agent.post("/api/admin/tax_fees").send(TAX)).status).toBe(409);
  });

  it("allows a fixed amount above 100 cents", async () => {
    const { agent } = await admin_agent(make_app());
    const res = await agent.post("/api/admin/tax_fees").send({ name: "terminal fee", category: "fee", type: "fixed", value: 75000, applies_to: "per_passenger" });
    expect(res.status).toBe(201);
  });

  it("is admin only", async () => {
    const ctx = make_app();
    const { agent } = await signed_up_agent(ctx);
    expect((await agent.get("/api/admin/tax_fees")).status).toBe(403);
    expect((await agent.post("/api/admin/promo_codes").send(PROMO)).status).toBe(403);
  });
});

describe("promo codes", () => {
  it("uppercases the code and shows plain dates", async () => {
    const { agent } = await admin_agent(make_app());
    const res = await agent.post("/api/admin/promo_codes").send(PROMO);
    expect(res.status).toBe(201);
    expect(res.body.data).toMatchObject({ code: "WELCOME10", valid_from: "2099-01-01", valid_to: "2099-12-31", used_count: 0 });
  });

  it("validates percent, dates and duplicates", async () => {
    const { agent } = await admin_agent(make_app());
    expect((await agent.post("/api/admin/promo_codes").send({ ...PROMO, value: 150 })).status).toBe(400);
    expect((await agent.post("/api/admin/promo_codes").send({ ...PROMO, value: 0 })).status).toBe(400);
    const dates = await agent.post("/api/admin/promo_codes").send({ ...PROMO, valid_to: "2098-01-01" });
    expect(dates.body.error.details).toContainEqual({ field: "valid_to", message: "Must Not Be Before the Start Date" });
    await agent.post("/api/admin/promo_codes").send(PROMO);
    expect((await agent.post("/api/admin/promo_codes").send({ ...PROMO, code: "Welcome10" })).status).toBe(409);
  });

  it("does not let max uses drop below used count, and keeps used codes", async () => {
    const ctx = make_app();
    const { agent } = await admin_agent(ctx);
    const id = (await agent.post("/api/admin/promo_codes").send(PROMO)).body.data.id;
    ctx.db.prepare("UPDATE promo_code SET used_count = 5 WHERE id = ?").run(id);
    expect((await agent.put(`/api/admin/promo_codes/${id}`).send({ ...PROMO, max_uses: 4 })).status).toBe(409);
    expect((await agent.put(`/api/admin/promo_codes/${id}`).send({ ...PROMO, max_uses: 5 })).status).toBe(200);
    expect((await agent.delete(`/api/admin/promo_codes/${id}`)).status).toBe(409);
    ctx.db.prepare("UPDATE promo_code SET used_count = 0 WHERE id = ?").run(id);
    expect((await agent.delete(`/api/admin/promo_codes/${id}`)).status).toBe(200);
    expect((await agent.delete(`/api/admin/promo_codes/${id}`)).status).toBe(404);
  });
});
