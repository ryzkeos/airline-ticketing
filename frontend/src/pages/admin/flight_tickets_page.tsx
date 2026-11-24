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
import { format_date_time, or_dash } from "../../shared/utils/format_utils";
import { class_label } from "../../types/seat_types";

const STATUS_OPTIONS = [
  { value: "", label: "all statuses" },
  ...["booked", "checked_in", "boarded", "no_show", "cancelled", "refunded"].map((value) => ({ value, label: value.replace("_", " ") })),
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
      toast.show(kind === "block" ? "seats blocked" : "seats unblocked", "success");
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
        <h1>{data ? `${data.flight.flight_number} tickets` : "flight tickets"}</h1>
        <div className="row_actions">
          <Link className="btn btn_secondary" to="/admin/flights">back to flights</Link>
          <a className="btn btn_secondary" href={EXPORT_LINKS.manifest(flight_id)} download>export csv</a>
        </div>
      </div>

      {!data && status === "loading" ? <SkeletonLines lines={6} label="loading tickets" /> : null}
      {!data && status === "error" ? <ErrorState message={error?.message ?? "could not load this flight"} on_retry={reload} /> : null}

      {data ? (
        <>
          <p className="muted">
            {data.flight.origin_code} to {data.flight.destination_code}, departs {format_date_time(data.flight.departure_at)},{" "}
            <span className={`status_badge status_${data.flight.status}`}>{data.flight.status}</span>
          </p>

          <div className="filter_row">
            <SelectField label="ticket status" value={status_filter} onChange={(event) => set_status_filter(event.target.value)} options={STATUS_OPTIONS} />
          </div>

          {data.tickets.length === 0 ? (
            <EmptyState title="no tickets" description={status_filter ? "no ticket has this status." : "nobody has booked this flight yet."} />
          ) : (
            <TableWrapper label="tickets">
              <table>
                <thead>
                  <tr><th>seat</th><th>passenger</th><th>type</th><th>class</th><th>status</th><th>ticket</th><th>pnr</th><th>meal</th><th>assistance</th></tr>
                </thead>
                <tbody>
                  {data.tickets.map((ticket) => (
                    <tr key={ticket.id}>
                      <td><strong>{ticket.seat_label ?? "lap"}</strong></td>
                      <td>{ticket.first_name} {ticket.last_name}</td>
                      <td>{ticket.passenger_type}</td>
                      <td>{class_label(ticket.class)}</td>
                      <td><span className="status_badge">{ticket.status.replace("_", " ")}</span></td>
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
            <h2 id="blocks_title">block seats</h2>
            <Banner kind="info">blocked seats cannot be booked. booked seats cannot be blocked. type seat numbers separated by commas.</Banner>
            <form className="filter_row" onSubmit={(event) => change_blocks(event, "block")} noValidate>
              <TextField label="seats" value={seat_text} onChange={(event) => set_seat_text(event.target.value)} hint="for example 12A, 12B" />
              <div className="row_actions">
                <Button type="submit" loading={busy}>block</Button>
                <Button type="button" variant="secondary" disabled={busy} onClick={(event) => change_blocks(event, "unblock")}>unblock</Button>
              </div>
            </form>
          </section>

          <section className="stack" aria-labelledby="map_title">
            <h2 id="map_title">seat map</h2>
            <SeatMap map={{ ...data.seat_map }} label="seat map with passenger names" />
          </section>
        </>
      ) : null}
    </div>
  );
}
