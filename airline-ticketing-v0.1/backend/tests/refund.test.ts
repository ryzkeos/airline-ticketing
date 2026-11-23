import { describe, expect, it } from "vitest";
import { refund_for_airline_cancel, refund_for_passenger, taxes_share } from "../src/modules/cancellations/refund.js";

describe("refund for a passenger cancel", () => {
  it("refundable: fare x percent minus the change fee", () => {
    const r = refund_for_passenger({ fare: 300000, seat_fee: 20000, is_refundable: true, refund_percent: 70, change_fee: 100000, taxes_share: 36000 });
    expect(r).toMatchObject({ refund: 110000, rule: "refundable", fare_refund: 210000, fee_charged: 100000, taxes_refund: 0 });
  });
  it("never goes below zero", () => {
    expect(refund_for_passenger({ fare: 100000, seat_fee: 0, is_refundable: true, refund_percent: 50, change_fee: 80000, taxes_share: 0 }).refund).toBe(0);
  });
  it("not refundable: only the taxes come back", () => {
    const r = refund_for_passenger({ fare: 300000, seat_fee: 20000, is_refundable: false, refund_percent: 0, change_fee: 100000, taxes_share: 36000 });
    expect(r).toMatchObject({ refund: 36000, rule: "not_refundable" });
  });
});

describe("refund when the airline cancels", () => {
  it("returns fare, seat extra and taxes", () => {
    expect(refund_for_airline_cancel({ fare: 300000, seat_fee: 20000, taxes_share: 36000 }).refund).toBe(356000);
  });
});

describe("taxes share", () => {
  it("splits taxes by fare", () => {
    expect(taxes_share(36000, 300000, 600000)).toBe(18000);
    expect(taxes_share(100, 0, 0)).toBe(0);
  });
});
