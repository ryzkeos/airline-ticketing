import { Link } from "react-router-dom";
import { Icon } from "../../components/common/icon";
import { SkeletonLines } from "../../components/common/skeleton";
import { EmptyState, ErrorState } from "../../components/common/state_blocks";
import { TableWrapper } from "../../components/common/table_wrapper";
import { EXPORT_LINKS, admin_service } from "../../services/admin_service";
import { use_async_data } from "../../shared/hooks/use_async_data";
import { format_date_time, format_money, title_case } from "../../shared/utils/format_utils";

function Stat({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="card stat_card">
      <p className="stat_label">{label}</p>
      <p className="stat_value">{value}</p>
    </div>
  );
}

const counts_text = (counts: Record<string, number>) =>
  Object.entries(counts).map(([name, n]) => `${title_case(name)} ${n}`).join(", ") || "None Yet";

export function DashboardPage() {
  const { status, data, error, reload } = use_async_data(admin_service.dashboard);

  return (
    <div className="stack">
      <div className="page_header">
        <h1>Dashboard</h1>
        <div className="row_actions export_actions">
          <a className="btn btn_secondary" href={EXPORT_LINKS.bookings} download>Export Bookings</a>
          <a className="btn btn_secondary" href={EXPORT_LINKS.customers} download>Export Customers</a>
        </div>
      </div>

      {!data && status === "loading" ? <SkeletonLines lines={6} label="Loading Dashboard" /> : null}
      {!data && status === "error" ? <ErrorState message={error?.message ?? "Could Not Load the Dashboard"} on_retry={reload} /> : null}

      {data ? (
        <>
          <div className="stat_grid">
            <Stat label="Net Revenue" value={format_money(data.revenue.net)} />
            <Stat label="Paid" value={format_money(data.revenue.paid)} />
            <Stat label="Refunded" value={format_money(data.revenue.refunded)} />
            <Stat label="Tickets Sold" value={data.tickets_sold} />
            <Stat label="Customers" value={data.customers} />
            <Stat label="Upcoming Flights" value={data.upcoming_flights} />
          </div>
          <p className="muted">Bookings: {counts_text(data.bookings_by_status)}. Flights: {counts_text(data.flights_by_status)}.</p>

          <section className="stack" aria-labelledby="occupancy_title">
            <h2 id="occupancy_title">Upcoming Flights</h2>
            {data.occupancy.length === 0 ? (
              <EmptyState title="No Upcoming Flights" description="Add a Flight to See Seat Use Here." />
            ) : (
              <TableWrapper label="Flight Seat Use">
                <table>
                  <thead>
                    <tr><th>Flight</th><th>Route</th><th>Departs</th><th>Status</th><th className="numeric">Booked</th><th className="numeric">Held</th><th>Tickets</th></tr>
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
                        <td><Link className="btn btn_ghost btn_icon" to={`/admin/flights/${flight.id}/tickets`} aria-label={`View Tickets of ${flight.flight_number}`} title={`View Tickets of ${flight.flight_number}`}><Icon name="ticket" size={18} /></Link></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </TableWrapper>
            )}
          </section>

          <div className="two_columns">
            <section className="stack" aria-labelledby="routes_title">
              <h2 id="routes_title">Top Routes</h2>
              {data.top_routes.length === 0 ? <p className="muted">No Tickets Sold Yet.</p> : (
                <ol className="plain_list">
                  {data.top_routes.map((route) => (
                    <li key={`${route.origin_code}${route.destination_code}`}>{route.origin_code} to {route.destination_code}: {route.tickets} Tickets</li>
                  ))}
                </ol>
              )}
            </section>
            <section className="stack" aria-labelledby="recent_title">
              <h2 id="recent_title">Recent Bookings</h2>
              {data.recent_bookings.length === 0 ? <p className="muted">No Bookings Yet.</p> : (
                <ul className="plain_list">
                  {data.recent_bookings.map((booking) => (
                    <li key={booking.id}>
                      <strong>{booking.pnr}</strong> {booking.contact_name}, {format_money(booking.total)}{" "}
                      <span className="status_badge">{title_case(booking.status)}</span>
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
