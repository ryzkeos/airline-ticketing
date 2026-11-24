import { useState } from "react";
import { Link } from "react-router-dom";
import { SkeletonLines } from "../../components/common/skeleton";
import { EmptyState, ErrorState } from "../../components/common/state_blocks";
import { TableWrapper } from "../../components/common/table_wrapper";
import { TextField } from "../../components/common/text_field";
import { admin_service } from "../../services/admin_service";
import { use_async_data } from "../../shared/hooks/use_async_data";
import { use_debounced_value } from "../../shared/hooks/use_debounced_value";
import { format_date_time, or_dash, title_case } from "../../shared/utils/format_utils";
import { class_label } from "../../types/seat_types";

export function TicketSearchPage() {
  const [search, set_search] = useState("");
  const q = use_debounced_value(search.trim(), 300);
  const enabled = q.length >= 2;
  const { status, data, error, reload } = use_async_data(() => (enabled ? admin_service.find_tickets(q) : Promise.resolve([])), [q]);

  return (
    <div className="stack">
      <div className="page_header"><h1>Find Tickets</h1></div>
      <TextField label="Ticket Number, PNR or Passenger Name" value={search} onChange={(event) => set_search(event.target.value)} hint="Type at Least 2 Characters" />

      {!enabled ? <EmptyState icon="search" title="Search for a Ticket" description="Find a Passenger by Ticket Number, Booking Code (PNR) or Name." /> : null}
      {enabled && !data && status === "loading" ? <SkeletonLines lines={4} label="Searching Tickets" /> : null}
      {enabled && !data && status === "error" ? <ErrorState message={error?.message ?? "Search Failed"} on_retry={reload} /> : null}
      {enabled && data && data.length === 0 ? <EmptyState title="No Tickets Found" description="Check the Spelling or Try the PNR." /> : null}
      {enabled && data && data.length > 0 ? (
        <TableWrapper label="Ticket Results">
          <table>
            <thead>
              <tr><th>Passenger</th><th>PNR</th><th>Ticket</th><th>Flight</th><th>Departs</th><th>Seat</th><th>Class</th><th>Status</th></tr>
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
                  <td><span className="status_badge">{title_case(ticket.status)}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        </TableWrapper>
      ) : null}
      <p className="muted"><Link to="/admin/flights">Open a Flight</Link> to See All of Its Tickets.</p>
    </div>
  );
}
