import { useState, type FormEvent } from "react";
import { Link, useParams } from "react-router-dom";
import { Banner } from "../../components/common/banner";
import { Button } from "../../components/common/button";
import { SelectField } from "../../components/common/select_field";
import { SkeletonLines } from "../../components/common/skeleton";
import { EmptyState, ErrorState } from "../../components/common/state_blocks";
import { TableWrapper } from "../../components/common/table_wrapper";
import { TextField } from "../../components/common/text_field";
import { use_toast } from "../../components/common/toast_provider";
import { SeatMap } from "../../components/seat_map/seat_map";
import { EXPORT_LINKS, admin_service } from "../../services/admin_service";
import { use_async_data } from "../../shared/hooks/use_async_data";
import { error_message_from } from "../../shared/utils/form_utils";
import { format_date_time, or_dash, title_case } from "../../shared/utils/format_utils";
import { class_label } from "../../types/seat_types";

const STATUS_OPTIONS = [
  { value: "", label: "All Statuses" },
  ...["booked", "checked_in", "boarded", "no_show", "cancelled", "refunded"].map((value) => ({ value, label: title_case(value) })),
];

export function FlightTicketsPage() {
  const flight_id = Number(useParams().id);
  const toast = use_toast();
  const [status_filter, set_status_filter] = useState("");
  const [seat_text, set_seat_text] = useState("");
  const [busy, set_busy] = useState(false);
  const { status, data, error, reload } = use_async_data(() => admin_service.manifest(flight_id, status_filter), [flight_id, status_filter]);

  const change_blocks = async (event: FormEvent, kind: "block" | "unblock") => {
    event.preventDefault();
    const seats = seat_text.split(/[\s,]+/).filter(Boolean).map((seat) => seat.toUpperCase());
    if (seats.length === 0 || busy) return;
    set_busy(true);
    try {
      if (kind === "block") await admin_service.block_seats(flight_id, seats);
      else await admin_service.unblock_seats(flight_id, seats);
      toast.show(kind === "block" ? "Seats Blocked" : "Seats Unblocked", "success");
      set_seat_text("");
      reload();
    } catch (caught) {
      toast.show(error_message_from(caught), "error");
    } finally {
      set_busy(false);
    }
  };

  return (
    <div className="stack">
      <div className="page_header">
        <div className="detail_title">
          <h1>{data ? `${data.flight.flight_number} Tickets` : "Flight Tickets"}</h1>
          {data ? <span className={`status_badge status_${data.flight.status}`}>{data.flight.status}</span> : null}
        </div>
        <div className="row_actions">
          <Link className="btn btn_secondary" to="/admin/flights">Back to Flights</Link>
          <a className="btn btn_secondary" href={EXPORT_LINKS.manifest(flight_id)} download>Export CSV</a>
        </div>
      </div>

      {!data && status === "loading" ? <SkeletonLines lines={6} label="Loading Tickets" /> : null}
      {!data && status === "error" ? <ErrorState message={error?.message ?? "Could Not Load This Flight"} on_retry={reload} /> : null}

      {data ? (
        <>
          <p className="muted">
            {data.flight.origin_code} to {data.flight.destination_code}, Departs {format_date_time(data.flight.departure_at)}
          </p>

          <div className="filter_row">
            <SelectField label="Ticket Status" value={status_filter} onChange={(event) => set_status_filter(event.target.value)} options={STATUS_OPTIONS} />
          </div>

          {data.tickets.length === 0 ? (
            <EmptyState title="No Tickets" description={status_filter ? "No Ticket Has This Status." : "Nobody Has Booked This Flight Yet."} />
          ) : (
            <TableWrapper label="Tickets">
              <table>
                <thead>
                  <tr><th>Seat</th><th>Passenger</th><th>Type</th><th>Class</th><th>Status</th><th>Ticket</th><th>PNR</th><th>Meal</th><th>Assistance</th></tr>
                </thead>
                <tbody>
                  {data.tickets.map((ticket) => (
                    <tr key={ticket.id}>
                      <td><strong>{ticket.seat_label ?? "Lap"}</strong></td>
                      <td>{ticket.first_name} {ticket.last_name}</td>
                      <td>{title_case(ticket.passenger_type)}</td>
                      <td>{class_label(ticket.class)}</td>
                      <td><span className="status_badge">{title_case(ticket.status)}</span></td>
                      <td className="truncate" title={ticket.ticket_number}>{ticket.ticket_number}</td>
                      <td>{ticket.pnr}</td>
                      <td>{or_dash(ticket.meal_preference)}</td>
                      <td className="truncate" title={ticket.special_assistance ?? ""}>{or_dash(ticket.special_assistance)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </TableWrapper>
          )}

          <section className="card stack" aria-labelledby="blocks_title">
            <div className="section_head">
              <h2 id="blocks_title">Block Seats</h2>
            </div>
            <p className="muted">Blocked seats cannot be booked. Booked seats cannot be blocked. Type seat numbers separated by commas.</p>
            <form className="block_form" onSubmit={(event) => change_blocks(event, "block")} noValidate>
              <TextField label="Seats" value={seat_text} onChange={(event) => set_seat_text(event.target.value)} hint="For Example 12A, 12B" />
              <div className="block_buttons">
                <Button type="submit" loading={busy}>Block</Button>
                <Button type="button" variant="secondary" disabled={busy} onClick={(event) => change_blocks(event, "unblock")}>Unblock</Button>
              </div>
            </form>
          </section>

          <section className="stack" aria-labelledby="map_title">
            <h2 id="map_title">Seat Map</h2>
            <SeatMap map={{ ...data.seat_map }} label="Seat Map With Passenger Names" />
          </section>
        </>
      ) : null}
    </div>
  );
}
