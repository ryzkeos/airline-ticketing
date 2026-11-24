import { useState } from "react";
import { Link } from "react-router-dom";
import { SkeletonLines } from "../../components/common/skeleton";
import { EmptyState, ErrorState } from "../../components/common/state_blocks";
import { TableWrapper } from "../../components/common/table_wrapper";
import { TextField } from "../../components/common/text_field";
import { admin_service } from "../../services/admin_service";
import { use_async_data } from "../../shared/hooks/use_async_data";
import { use_debounced_value } from "../../shared/hooks/use_debounced_value";
import { format_date_time, or_dash } from "../../shared/utils/format_utils";
import { class_label } from "../../types/seat_types";

export function TicketSearchPage() {
  const [search, set_search] = useState("");
  const q = use_debounced_value(search.trim(), 300);
  const enabled = q.length >= 2;
  const { status, data, error, reload } = use_async_data(() => (enabled ? admin_service.find_tickets(q) : Promise.resolve([])), [q]);

  return (
    <div className="stack">
      <div className="page_header"><h1>find tickets</h1></div>
      <TextField label="ticket number, pnr or passenger name" value={search} onChange={(event) => set_search(event.target.value)} hint="type at least 2 characters" />

      {!enabled ? <EmptyState icon="search" title="search for a ticket" description="find a passenger by ticket number, booking code (pnr) or name." /> : null}
      {enabled && !data && status === "loading" ? <SkeletonLines lines={4} label="searching tickets" /> : null}
      {enabled && !data && status === "error" ? <ErrorState message={error?.message ?? "search failed"} on_retry={reload} /> : null}
      {enabled && data && data.length === 0 ? <EmptyState title="no tickets found" description="check the spelling or try the pnr." /> : null}
      {enabled && data && data.length > 0 ? (
        <TableWrapper label="ticket results">
          <table>
            <thead>
              <tr><th>passenger</th><th>pnr</th><th>ticket</th><th>flight</th><th>departs</th><th>seat</th><th>class</th><th>status</th></tr>
            </thead>
            <tbody>
              {data.map((ticket) => (
                <tr key={ticket.id}>
                  <td>{ticket.passenger_name}</td>
                  <td>{ticket.pnr}</td>
                  <td className="truncate" title={ticket.ticket_number}>{ticket.ticket_number}</td>
                  <td>{ticket.flight_number}</td>
                  <td>{format_date_time(ticket.departure_at)}</td>
                  <td>{or_dash(ticket.seat_label)}</td>
                  <td>{class_label(ticket.class)}</td>
                  <td><span className="status_badge">{ticket.status.replace("_", " ")}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        </TableWrapper>
      ) : null}
      <p className="muted"><Link to="/admin/flights">open a flight</Link> to see all of its tickets.</p>
    </div>
  );
}
