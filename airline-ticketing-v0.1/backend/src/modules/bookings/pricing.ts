import type { PassengerType, SeatClass } from "../../shared/constants/domain.js";

/** what each passenger type pays of the adult fare. */
export const FARE_FACTOR: Record<PassengerType, number> = { adult: 1, child: 0.75, infant: 0.1 };

export interface PriceLine {
  passenger_type: PassengerType;
  flight_id: number;
  class: SeatClass;
  /** class base price in cents, before the passenger type factor */
  base_price: number;
  /** seat extra in cents. infants have no seat, so always 0 */
  seat_fee: number;
}

export interface TaxFeeRule {
  name: string;
  category: "tax" | "fee";
  type: "percent" | "fixed";
  value: number;
  applies_to: "fare" | "total" | "per_passenger";
}

export interface PromoRule {
  code: string;
  discount_type: "percent" | "fixed";
  value: number;
}

export interface PricedLine extends PriceLine {
  fare: number;
}

export interface Charge {
  name: string;
  category: "tax" | "fee";
  amount: number;
}

export interface PriceBreakdown {
  lines: PricedLine[];
  fares: number;
  seat_fees: number;
  /** fares plus seat fees */
  subtotal: number;
  charges: Charge[];
  taxes: number;
  fees: number;
  discount: number;
  total: number;
}

export const fare_for = (passenger_type: PassengerType, base_price: number) => Math.round(base_price * FARE_FACTOR[passenger_type]);

/**
 * price of a whole booking, in cents.
 *  - fare: class base price times the passenger factor (child 75%, infant 10%).
 *  - subtotal: fares plus seat extras.
 *  - taxes and fees come from the settings:
 *      percent on "fare" uses the fares, percent on "total" uses the subtotal,
 *      fixed on "fare" or "total" is charged once per booking,
 *      "per_passenger" is charged per ticket: a fixed amount each, or a percent of that ticket's fare.
 *  - promo: percent or fixed off the subtotal, never more than the subtotal. taxes are not reduced by it.
 * every amount is rounded to a whole cent on its own, so the parts always add up to the total.
 */
export function price_booking(lines: readonly PriceLine[], rules: readonly TaxFeeRule[], promo?: PromoRule | null): PriceBreakdown {
  const priced: PricedLine[] = lines.map((line) => ({ ...line, fare: fare_for(line.passenger_type, line.base_price) }));
  const fares = priced.reduce((sum, line) => sum + line.fare, 0);
  const seat_fees = priced.reduce((sum, line) => sum + line.seat_fee, 0);
  const subtotal = fares + seat_fees;

  const charges: Charge[] = rules.map((rule) => {
    let amount: number;
    if (rule.applies_to === "per_passenger") {
      amount = priced.reduce((sum, line) => sum + (rule.type === "fixed" ? rule.value : Math.round((line.fare * rule.value) / 100)), 0);
    } else if (rule.type === "fixed") {
      amount = rule.value;
    } else {
      amount = Math.round(((rule.applies_to === "fare" ? fares : subtotal) * rule.value) / 100);
    }
    return { name: rule.name, category: rule.category, amount };
  });
  const taxes = charges.filter((charge) => charge.category === "tax").reduce((sum, charge) => sum + charge.amount, 0);
  const fees = charges.filter((charge) => charge.category === "fee").reduce((sum, charge) => sum + charge.amount, 0);

  let discount = 0;
  if (promo) discount = promo.discount_type === "percent" ? Math.round((subtotal * promo.value) / 100) : promo.value;
  discount = Math.min(discount, subtotal);

  return { lines: priced, fares, seat_fees, subtotal, charges, taxes, fees, discount, total: subtotal + taxes + fees - discount };
}
