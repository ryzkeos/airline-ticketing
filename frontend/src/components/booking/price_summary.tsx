import { format_money, title_case } from "../../shared/utils/format_utils";
import type { Quote } from "../../types/booking_types";

const LABEL: Record<string, string> = { adult: "Adult", child: "Child (75%)", infant: "Infant (10%)" };

/** the price breakdown, line by line, so nothing in the total is a surprise. */
export function PriceSummary({ quote }: { quote: Quote }) {
  const per_type = (["adult", "child", "infant"] as const)
    .map((type) => ({ type, lines: quote.lines.filter((line) => line.passenger_type === type) }))
    .filter((group) => group.lines.length > 0);
  return (
    <dl className="price_summary" aria-label="Price Summary">
      {per_type.map(({ type, lines }) => (
        <div key={type} className="price_row">
          <dt>
            {lines.length} x {LABEL[type]} Fare
          </dt>
          <dd>{format_money(lines.reduce((sum, line) => sum + line.fare, 0))}</dd>
        </div>
      ))}
      {quote.seat_fees > 0 ? (
        <div className="price_row">
          <dt>Seat Extras</dt>
          <dd>{format_money(quote.seat_fees)}</dd>
        </div>
      ) : null}
      {quote.charges.map((charge) => (
        <div key={charge.name} className="price_row">
          <dt>
            {charge.name} ({title_case(charge.category)})
          </dt>
          <dd>{format_money(charge.amount)}</dd>
        </div>
      ))}
      {quote.discount > 0 ? (
        <div className="price_row">
          <dt>Promo {quote.promo_code}</dt>
          <dd>-{format_money(quote.discount)}</dd>
        </div>
      ) : null}
      <div className="price_row price_total">
        <dt>Total</dt>
        <dd>{format_money(quote.total)}</dd>
      </div>
    </dl>
  );
}
