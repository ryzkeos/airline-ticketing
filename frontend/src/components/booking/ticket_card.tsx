import QRCode from "qrcode";
import { useEffect, useState } from "react";
import { Marquee } from "../common/marquee";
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

const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
const STATUS_TEXT: Record<string, string> = { booked: "Booked", checked_in: "Checked In", boarded: "Boarded", no_show: "No Show", cancelled: "Cancelled", refunded: "Refunded" };

export function TicketCard({ ticket, passenger, children }: { ticket: BookingTicket; passenger: BookingPassenger | undefined; children?: React.ReactNode }) {
  const name = passenger ? `${capital(passenger.title)} ${passenger.first_name} ${passenger.last_name}` : "Passenger";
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
          <div><dt><Marquee>Ticket Number</Marquee></dt><dd><Marquee>{`${ticket.ticket_number}`}</Marquee></dd></div>
          <div><dt><Marquee>Departs</Marquee></dt><dd><Marquee>{`${format_date_time(ticket.departure_at, ticket.origin_timezone)}`}</Marquee></dd></div>
          <div><dt><Marquee>Arrives</Marquee></dt><dd><Marquee>{`${format_date_time(ticket.arrival_at, ticket.destination_timezone)}`}</Marquee></dd></div>
          <div><dt><Marquee>Seat</Marquee></dt><dd><Marquee>{`${ticket.seat_label ?? "Infant, No Seat"}`}</Marquee></dd></div>
          <div><dt><Marquee>Class</Marquee></dt><dd><Marquee>{`${class_label(ticket.class)}`}</Marquee></dd></div>
          <div><dt><Marquee>Boarding Group</Marquee></dt><dd><Marquee>{`${ticket.boarding_group}`}</Marquee></dd></div>
          <div><dt><Marquee>Terminal and Gate</Marquee></dt><dd><Marquee>{`${ticket.terminal} / ${ticket.gate}`}</Marquee></dd></div>
          <div><dt><Marquee>Boarding</Marquee></dt><dd><Marquee>{`${format_date_time(ticket.boarding_at, ticket.origin_timezone)}`}</Marquee></dd></div>
          <div><dt><Marquee>Checked Baggage</Marquee></dt><dd><Marquee>{`${ticket.baggage_kg} kg`}</Marquee></dd></div>
          <div><dt><Marquee>Fare and Seat Extra</Marquee></dt><dd><Marquee>{`${format_money(ticket.fare)} + ${format_money(ticket.seat_fee)}`}</Marquee></dd></div>
        </dl>
        <TicketQr text={ticket.qr_code_data} label={`QR Code for Ticket ${ticket.ticket_number}`} />
      </div>
      {children}
    </article>
  );
}

