import { describe, expect, it } from "vitest";
import { fare_for, price_booking, type PriceLine, type TaxFeeRule } from "../src/modules/bookings/pricing.js";

const adult: PriceLine = { passenger_type: "adult", flight_id: 1, class: "economy", base_price: 300000, seat_fee: 20000 };
const child: PriceLine = { passenger_type: "child", flight_id: 1, class: "economy", base_price: 300000, seat_fee: 0 };
const infant: PriceLine = { passenger_type: "infant", flight_id: 1, class: "economy", base_price: 300000, seat_fee: 0 };

const vat: TaxFeeRule = { name: "VAT", category: "tax", type: "percent", value: 12, applies_to: "fare" };

describe("fares by passenger type", () => {
  it("charges 100% for adults, 75% for children and 10% for infants", () => {
    expect(fare_for("adult", 300000)).toBe(300000);
    expect(fare_for("child", 300000)).toBe(225000);
    expect(fare_for("infant", 300000)).toBe(30000);
  });
  it("rounds to a whole cent", () => {
    expect(fare_for("child", 1001)).toBe(751);
    expect(fare_for("infant", 1005)).toBe(101);
  });
});

describe("price_booking", () => {
  it("adds class price and seat extra, with the child and infant discounts", () => {
    const result = price_booking([adult, child, infant], []);
    expect(result.fares).toBe(300000 + 225000 + 30000);
    expect(result.seat_fees).toBe(20000);
    expect(result.subtotal).toBe(575000);
    expect(result.total).toBe(575000);
  });

  it("applies percent taxes on fares only, and on the subtotal when it applies to total", () => {
    const on_fare = price_booking([adult], [vat]);
    expect(on_fare.taxes).toBe(36000);
    const on_total = price_booking([adult], [{ ...vat, applies_to: "total" }]);
    expect(on_total.taxes).toBe(38400);
  });

  it("charges fixed fees once per booking, or per ticket for per_passenger", () => {
    const once = price_booking([adult, child], [{ name: "service", category: "fee", type: "fixed", value: 10000, applies_to: "total" }]);
    expect(once.fees).toBe(10000);
    const each = price_booking([adult, child, infant], [{ name: "terminal", category: "fee", type: "fixed", value: 75000, applies_to: "per_passenger" }]);
    expect(each.fees).toBe(225000);
    const pct = price_booking([adult, child], [{ name: "x", category: "tax", type: "percent", value: 10, applies_to: "per_passenger" }]);
    expect(pct.taxes).toBe(30000 + 22500);
  });

  it("applies a promo to the subtotal and never goes below zero", () => {
    const percent = price_booking([adult], [vat], { code: "A", discount_type: "percent", value: 10 });
    expect(percent.discount).toBe(32000);
    expect(percent.total).toBe(320000 + 36000 - 32000);
    const huge = price_booking([adult], [], { code: "B", discount_type: "fixed", value: 99999999 });
    expect(huge.discount).toBe(320000);
    expect(huge.total).toBe(0);
  });

  it("keeps the parts equal to the total", () => {
    const rules: TaxFeeRule[] = [vat, { name: "fee", category: "fee", type: "fixed", value: 12345, applies_to: "total" }];
    const r = price_booking([adult, child, infant], rules, { code: "C", discount_type: "percent", value: 7 });
    expect(r.total).toBe(r.subtotal + r.taxes + r.fees - r.discount);
    expect(r.charges.reduce((sum, c) => sum + c.amount, 0)).toBe(r.taxes + r.fees);
  });
});
