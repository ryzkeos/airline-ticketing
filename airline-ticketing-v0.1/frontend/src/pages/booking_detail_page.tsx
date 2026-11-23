import { Link, useParams } from "react-router-dom";
import { PriceSummary } from "../components/booking/price_summary";
import { TicketCard } from "../components/booking/ticket_card";
import { SkeletonLines } from "../components/common/skeleton";
import { ErrorState } from "../components/common/state_blocks";
import { booking_service } from "../services/booking_service";
import { use_async_data } from "../shared/hooks/use_async_data";
import { format_date_time, format_money } from "../shared/utils/format_utils";
import type { BookingDetail, Quote } from "../types/booking_types";

/** the stored totals shown in the same layout as the price summary on the booking page. */
function stored_summary(booking: BookingDetail): Quote {
  const per_ticket = booking.tickets;
  return {
    lines: per_ticket.map((ticket) => ({
      passenger_type: booking.passengers.find((person) => person.id === ticket.passenger_id)?.passenger_type ?? "adult",
      flight_id: ticket.flight_id, class: ticket.class, base_price: ticket.fare, seat_fee: ticket.seat_fee, fare: ticket.fare,
    })),
    fares: per_ticket.reduce((sum, ticket) => sum + ticket.fare, 0),
    seat_fees: per_ticket.reduce((sum, ticket) => sum + ticket.seat_fee, 0),
    subtotal: booking.subtotal,
    charges: [
      ...(booking.taxes > 0 ? [{ name: "taxes", category: "tax" as const, amount: booking.taxes }] : []),
      ...(booking.fees > 0 ? [{ name: "fees", category: "fee" as const, amount: booking.fees }] : []),
    ],
    taxes: booking.taxes, fees: booking.fees, discount: booking.discount, total: booking.total, promo_code: booking.promo_code,
  };
}

export function BookingDetailPage() {
  const { id } = useParams();
  const { status, data, error, reload } = use_async_data(() => booking_service.get(Number(id)), [id]);

  if (!data && status === "loading") return <SkeletonLines lines={6} label="loading the booking" />;
  if (!data) return <ErrorState message={error?.message ?? "could not load this booking"} on_retry={reload} />;

  const booking = data;
  return (
    <div className="stack">
      <p>
        <Link to="/bookings">back to my bookings</Link>
      </p>
      <h1>booking {booking.pnr}</h1>
      <p>
        <span className="status_badge">{booking.status}</span> booked on {format_date_time(booking.created_at, "UTC")} (utc)
      </p>

      {booking.tickets.length === 0 ? <p>no tickets were issued for this booking.</p> : null}
      {booking.tickets.map((ticket) => (
        <TicketCard key={ticket.id} ticket={ticket} passenger={booking.passengers.find((person) => person.id === ticket.passenger_id)} />
      ))}

      <section className="card stack" aria-label="payment summary">
        <h2>payment</h2>
        {booking.tickets.length > 0 ? <PriceSummary quote={stored_summary(booking)} /> : <p>total {format_money(booking.total)}</p>}
        <ul>
          {booking.payments.map((payment) => (
            <li key={payment.id}>
              {payment.status}: {format_money(payment.amount)}, {payment.method}, ref {payment.reference}
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
