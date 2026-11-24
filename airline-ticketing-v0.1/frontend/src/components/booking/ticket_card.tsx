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

const STATUS_TEXT: Record<string, string> = { booked: "Booked", checked_in: "Checked In", boarded: "Boarded", no_show: "No Show", cancelled: "Cancelled", refunded: "Refunded" };

export function TicketCard({ ticket, passenger, children }: { ticket: BookingTicket; passenger: BookingPassenger | undefined; children?: React.ReactNode }) {
  const name = passenger ? `${passenger.title} ${passenger.first_name} ${passenger.last_name}` : "passenger";
  return (
    <article className="card ticket_card" aria-label={`Ticket ${ticket.ticket_number}`}>
      <header>
        <h3>
          {ticket.origin_code} to {ticket.destination_code}, {ticket.flight_number}
        </h3>
        <p>
          {name}, <span className="status_badge">{STATUS_TEXT[ticket.status] ?? ticket.status}</span>
        </p>
      </header>
      {ticket.flight_status === "delayed" ? <p className="status_badge status_delayed">Flight Delayed by {ticket.delay_minutes} Minutes</p> : null}
      {ticket.flight_status === "cancelled" ? <p className="status_badge status_cancelled">Flight Cancelled</p> : null}
      {ticket.status === "checked_in" ? <p className="status_badge status_arrived">Boarding Pass Ready</p> : null}
      <div className="ticket_card_body">
        <dl className="ticket_facts">
          <div><dt>Ticket Number</dt><dd>{ticket.ticket_number}</dd></div>
          <div><dt>Departs</dt><dd>{format_date_time(ticket.departure_at, ticket.origin_timezone)}</dd></div>
          <div><dt>Arrives</dt><dd>{format_date_time(ticket.arrival_at, ticket.destination_timezone)}</dd></div>
          <div><dt>Seat</dt><dd>{ticket.seat_label ?? "Infant, No Seat"}</dd></div>
          <div><dt>Class</dt><dd>{class_label(ticket.class)}</dd></div>
          <div><dt>Boarding Group</dt><dd>{ticket.boarding_group}</dd></div>
          <div><dt>Terminal and Gate</dt><dd>{ticket.terminal} / {ticket.gate}</dd></div>
          <div><dt>Boarding</dt><dd>{format_date_time(ticket.boarding_at, ticket.origin_timezone)}</dd></div>
          <div><dt>Checked Baggage</dt><dd>{ticket.baggage_kg} kg</dd></div>
          <div><dt>Fare and Seat Extra</dt><dd>{format_money(ticket.fare)} + {format_money(ticket.seat_fee)}</dd></div>
        </dl>
        <TicketQr text={ticket.qr_code_data} label={`QR Code for Ticket ${ticket.ticket_number}`} />
      </div>
      {children}
    </article>
  );
}

