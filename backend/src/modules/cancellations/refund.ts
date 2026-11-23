export interface RefundInput {
  fare: number;
  seat_fee: number;
  is_refundable: boolean;
  refund_percent: number;
  change_fee: number;
  /** this ticket's share of the booking's taxes */
  taxes_share: number;
}

export interface RefundResult {
  refund: number;
  rule: "refundable" | "not_refundable" | "full";
  /** short words for the screen, for example "70% of the fare, minus the 1,000.00 change fee" */
  fare_refund: number;
  taxes_refund: number;
  fee_charged: number;
}

/**
 * refund for one ticket, in cents, when the passenger cancels.
 *  - refundable fare: fare x refund percent, minus the change fee, never below zero.
 *  - not refundable fare: only the taxes of that ticket come back.
 * seat extras and booking fees are not refunded when the passenger cancels.
 */
export function refund_for_passenger(input: RefundInput): RefundResult {
  if (!input.is_refundable) {
    return { refund: input.taxes_share, rule: "not_refundable", fare_refund: 0, taxes_refund: input.taxes_share, fee_charged: 0 };
  }
  const fare_refund = Math.round((input.fare * input.refund_percent) / 100);
  const refund = Math.max(0, fare_refund - input.change_fee);
  return { refund, rule: "refundable", fare_refund, taxes_refund: 0, fee_charged: fare_refund - refund };
}

/** refund when the airline cancels the flight: everything paid for the ticket, fare, seat extra and taxes. */
export function refund_for_airline_cancel(input: Pick<RefundInput, "fare" | "seat_fee" | "taxes_share">): RefundResult {
  const refund = input.fare + input.seat_fee + input.taxes_share;
  return { refund, rule: "full", fare_refund: input.fare + input.seat_fee, taxes_refund: input.taxes_share, fee_charged: 0 };
}

/** a ticket's part of the booking's taxes, in proportion to its fare. */
export function taxes_share(booking_taxes: number, ticket_fare: number, all_fares: number): number {
  return all_fares === 0 ? 0 : Math.round((booking_taxes * ticket_fare) / all_fares);
}
