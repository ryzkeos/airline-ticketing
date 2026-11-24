import { Link } from "react-router-dom";
import { SkeletonLines } from "../../components/common/skeleton";
import { EmptyState, ErrorState } from "../../components/common/state_blocks";
import { TableWrapper } from "../../components/common/table_wrapper";
import { EXPORT_LINKS, admin_service } from "../../services/admin_service";
import { use_async_data } from "../../shared/hooks/use_async_data";
import { format_date_time, format_money } from "../../shared/utils/format_utils";

function Stat({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="card stat_card">
      <p className="stat_label">{label}</p>
      <p className="stat_value">{value}</p>
    </div>
  );
}

const counts_text = (counts: Record<string, number>) =>
  Object.entries(counts).map(([name, n]) => `${name.replace("_", " ")} ${n}`).join(", ") || "none yet";

export function DashboardPage() {
  const { status, data, error, reload } = use_async_data(admin_service.dashboard);

  return (
    <div className="stack">
      <div className="page_header">
        <h1>dashboard</h1>
        <div className="row_actions">
          <a className="btn btn_secondary" href={EXPORT_LINKS.bookings} download>export bookings</a>
          <a className="btn btn_secondary" href={EXPORT_LINKS.customers} download>export customers</a>
        </div>
      </div>

      {!data && status === "loading" ? <SkeletonLines lines={6} label="loading dashboard" /> : null}
      {!data && status === "error" ? <ErrorState message={error?.message ?? "could not load the dashboard"} on_retry={reload} /> : null}

      {data ? (
        <>
          <div className="stat_grid">
            <Stat label="net revenue" value={format_money(data.revenue.net)} />
            <Stat label="paid" value={format_money(data.revenue.paid)} />
            <Stat label="refunded" value={format_money(data.revenue.refunded)} />
            <Stat label="tickets sold" value={data.tickets_sold} />
            <Stat label="customers" value={data.customers} />
            <Stat label="upcoming flights" value={data.upcoming_flights} />
          </div>
          <p className="muted">bookings: {counts_text(data.bookings_by_status)}. flights: {counts_text(data.flights_by_status)}.</p>

          <section className="stack" aria-labelledby="occupancy_title">
            <h2 id="occupancy_title">upcoming flights</h2>
            {data.occupancy.length === 0 ? (
              <EmptyState title="no upcoming flights" description="add a flight to see seat use here." />
            ) : (
              <TableWrapper label="flight seat use">
                <table>
                  <thead>
                    <tr><th>flight</th><th>route</th><th>departs</th><th>status</th><th className="numeric">booked</th><th className="numeric">held</th><th>tickets</th></tr>
                  </thead>
                  <tbody>
                    {data.occupancy.map((flight) => (
                      <tr key={flight.id}>
                        <td><strong>{flight.flight_number}</strong></td>
                        <td>{flight.origin_code} to {flight.destination_code}</td>
                        <td>{format_date_time(flight.departure_at)}</td>
                        <td><span className={`status_badge status_${flight.status}`}>{flight.status}</span></td>
                        <td className="numeric">{flight.booked_seats} / {flight.total_seats}</td>
                        <td className="numeric">{flight.held_seats}</td>
                        <td><Link to={`/admin/flights/${flight.id}/tickets`}>view tickets</Link></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </TableWrapper>
            )}
          </section>

          <div className="two_columns">
            <section className="stack" aria-labelledby="routes_title">
              <h2 id="routes_title">top routes</h2>
              {data.top_routes.length === 0 ? <p className="muted">no tickets sold yet.</p> : (
                <ol className="plain_list">
                  {data.top_routes.map((route) => (
                    <li key={`${route.origin_code}${route.destination_code}`}>{route.origin_code} to {route.destination_code}: {route.tickets} tickets</li>
                  ))}
                </ol>
              )}
            </section>
            <section className="stack" aria-labelledby="recent_title">
              <h2 id="recent_title">recent bookings</h2>
              {data.recent_bookings.length === 0 ? <p className="muted">no bookings yet.</p> : (
                <ul className="plain_list">
                  {data.recent_bookings.map((booking) => (
                    <li key={booking.id}>
                      <strong>{booking.pnr}</strong> {booking.contact_name}, {format_money(booking.total)}{" "}
                      <span className="status_badge">{booking.status}</span>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        </>
      ) : null}
    </div>
  );
}
