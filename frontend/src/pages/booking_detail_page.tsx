import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { CancelModal } from "../components/booking/cancel_modal";
import { Banner } from "../components/common/banner";
import { Button } from "../components/common/button";
import { use_toast } from "../components/common/toast_provider";
import { PriceSummary } from "../components/booking/price_summary";
import { TicketCard } from "../components/booking/ticket_card";
import { SkeletonLines } from "../components/common/skeleton";
import { ErrorState } from "../components/common/state_blocks";
import { booking_service } from "../services/booking_service";
import { use_async_data } from "../shared/hooks/use_async_data";
import { error_message_from } from "../shared/utils/form_utils";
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
  const toast = use_toast();
  const [cancelling, set_cancelling] = useState(false);
  const [checking_in, set_checking_in] = useState<number | null>(null);
  // a copy of the booking after an action, so the page updates without another request
  const [fresh, set_fresh] = useState<BookingDetail | null>(null);

  const check_in = async (flight_id: number) => {
    set_checking_in(flight_id);
    try {
      set_fresh(await booking_service.check_in(Number(id), flight_id));
      toast.show("checked in. your boarding pass is ready below.", "success");
    } catch (caught) {
      toast.show(error_message_from(caught), "error");
    } finally {
      set_checking_in(null);
    }
  };

  if (!data && status === "loading") return <SkeletonLines lines={6} label="loading the booking" />;
  if (!data) return <ErrorState message={error?.message ?? "could not load this booking"} on_retry={reload} />;

  const booking = fresh ?? data;
  const now = new Date().toISOString();
  // one check in button per flight that still has tickets waiting
  const waiting = [...new Map(booking.tickets.filter((ticket) => ticket.status === "booked").map((ticket) => [ticket.flight_id, ticket])).values()];
  const can_cancel = booking.tickets.some((ticket) => ticket.status === "booked" || ticket.status === "checked_in");
  return (
    <div className="stack">
      <p>
        <Link to="/bookings">back to my bookings</Link>
      </p>
      <h1>booking {booking.pnr}</h1>
      <p>
        <span className="status_badge">{booking.status}</span> booked on {format_date_time(booking.created_at, "UTC")} (utc)
      </p>

      {booking.status === "refunded" || booking.status === "cancelled" ? <Banner kind="info">this booking is {booking.status}.</Banner> : null}

      {waiting.map((ticket) => {
        const open = now >= ticket.checkin_open_at && now <= ticket.checkin_close_at && ["scheduled", "delayed", "boarding"].includes(ticket.flight_status);
        return (
          <div key={ticket.flight_id} className="card row_actions">
            <span>
              {ticket.flight_number}: check in opens {format_date_time(ticket.checkin_open_at, ticket.origin_timezone)} and closes {format_date_time(ticket.checkin_close_at, ticket.origin_timezone)}.
            </span>
            <Button onClick={() => check_in(ticket.flight_id)} loading={checking_in === ticket.flight_id} disabled={!open}>
              check in for {ticket.flight_number}
            </Button>
          </div>
        );
      })}

      {booking.tickets.length === 0 ? <p>no tickets were issued for this booking.</p> : null}
      {booking.tickets.map((ticket) => (
        <TicketCard key={ticket.id} ticket={ticket} passenger={booking.passengers.find((person) => person.id === ticket.passenger_id)} />
      ))}

      {can_cancel ? (
        <div className="row_actions">
          <Button variant="danger" onClick={() => set_cancelling(true)}>
            cancel tickets
          </Button>
        </div>
      ) : null}
      {cancelling ? (
        <CancelModal
          booking={booking}
          onClose={() => set_cancelling(false)}
          onDone={(updated) => {
            set_fresh(updated);
            set_cancelling(false);
          }}
        />
      ) : null}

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
