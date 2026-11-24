import QRCode from "qrcode";
import { useEffect, useState } from "react";
import { format_date_time, format_money } from "../../shared/utils/format_utils";
import { class_label } from "../../types/seat_types";
import type { BookingPassenger, BookingTicket } from "../../types/booking_types";

/** a qr code of the ticket data, drawn in the browser as an svg. */
function TicketQr({ text, label }: { text: string; label: string }) {
  const [svg, set_svg] = useState<string | null>(null);
  useEffect(() => {
    let cancelled = false;
    QRCode.toString(text, { type: "svg", margin: 0, errorCorrectionLevel: "M" })
      .then((markup) => !cancelled && set_svg(markup))
      .catch(() => !cancelled && set_svg(null));
    return () => {
      cancelled = true;
    };
  }, [text]);
  // the svg comes from our own library call on our own data, not from user html
  return svg ? <div className="ticket_qr" role="img" aria-label={label} dangerouslySetInnerHTML={{ __html: svg }} /> : <div className="ticket_qr" aria-hidden="true" />;
}

const STATUS_TEXT: Record<string, string> = { booked: "booked", checked_in: "checked in", boarded: "boarded", no_show: "no show", cancelled: "cancelled", refunded: "refunded" };

export function TicketCard({ ticket, passenger, children }: { ticket: BookingTicket; passenger: BookingPassenger | undefined; children?: React.ReactNode }) {
  const name = passenger ? `${passenger.title} ${passenger.first_name} ${passenger.last_name}` : "passenger";
  return (
    <article className="card ticket_card" aria-label={`ticket ${ticket.ticket_number}`}>
      <header>
        <h3>
          {ticket.origin_code} to {ticket.destination_code}, {ticket.flight_number}
        </h3>
        <p>
          {name}, <span className="status_badge">{STATUS_TEXT[ticket.status] ?? ticket.status}</span>
        </p>
      </header>
      {ticket.flight_status === "delayed" ? <p className="status_badge status_delayed">flight delayed by {ticket.delay_minutes} minutes</p> : null}
      {ticket.flight_status === "cancelled" ? <p className="status_badge status_cancelled">flight cancelled</p> : null}
      {ticket.status === "checked_in" ? <p className="status_badge status_arrived">boarding pass ready</p> : null}
      <div className="ticket_card_body">
        <dl className="ticket_facts">
          <div><dt>ticket number</dt><dd>{ticket.ticket_number}</dd></div>
          <div><dt>departs</dt><dd>{format_date_time(ticket.departure_at, ticket.origin_timezone)}</dd></div>
          <div><dt>arrives</dt><dd>{format_date_time(ticket.arrival_at, ticket.destination_timezone)}</dd></div>
          <div><dt>seat</dt><dd>{ticket.seat_label ?? "infant, no seat"}</dd></div>
          <div><dt>class</dt><dd>{class_label(ticket.class)}</dd></div>
          <div><dt>boarding group</dt><dd>{ticket.boarding_group}</dd></div>
          <div><dt>terminal and gate</dt><dd>{ticket.terminal} / {ticket.gate}</dd></div>
          <div><dt>boarding</dt><dd>{format_date_time(ticket.boarding_at, ticket.origin_timezone)}</dd></div>
          <div><dt>checked baggage</dt><dd>{ticket.baggage_kg} kg</dd></div>
          <div><dt>fare and seat extra</dt><dd>{format_money(ticket.fare)} + {format_money(ticket.seat_fee)}</dd></div>
        </dl>
        <TicketQr text={ticket.qr_code_data} label={`qr code for ticket ${ticket.ticket_number}`} />
      </div>
      {children}
    </article>
  );
}

