import { Link } from "react-router-dom";
import { SkeletonLines } from "../components/common/skeleton";
import { EmptyState, ErrorState } from "../components/common/state_blocks";
import { TableWrapper } from "../components/common/table_wrapper";
import { booking_service } from "../services/booking_service";
import { use_async_data } from "../shared/hooks/use_async_data";
import { format_date_time, format_money } from "../shared/utils/format_utils";

export function BookingsPage() {
  const { status, data, error, reload } = use_async_data(booking_service.list);
  return (
    <div className="stack">
      <h1>my bookings</h1>
      {!data && status === "loading" ? <SkeletonLines lines={4} label="loading your bookings" /> : null}
      {!data && status === "error" ? <ErrorState message={error?.message ?? "could not load your bookings"} on_retry={reload} /> : null}
      {data && data.length === 0 ? (
        <EmptyState title="no bookings yet" description="when you book a flight it shows up here." action={<Link to="/search" className="btn btn_primary">search flights</Link>} />
      ) : null}
      {data && data.length > 0 ? (
        <TableWrapper label="my bookings">
          <table>
            <thead>
              <tr>
                <th>booking</th>
                <th>trip</th>
                <th>departs</th>
                <th>status</th>
                <th className="numeric">passengers</th>
                <th className="numeric">total</th>
              </tr>
            </thead>
            <tbody>
              {data.map((booking) => {
                const first = booking.legs[0];
                const trip = booking.legs.map((leg) => `${leg.origin} to ${leg.destination}`).join(", ");
                return (
                  <tr key={booking.id}>
                    <td>
                      <Link to={`/bookings/${booking.id}`} aria-label={`open booking ${booking.pnr}`}>
                        <strong>{booking.pnr}</strong>
                      </Link>
                    </td>
                    <td title={trip}>{trip}</td>
                    <td>{first ? format_date_time(first.departure_at, "UTC") : "none"}</td>
                    <td><span className="status_badge">{booking.status}</span></td>
                    <td className="numeric">{booking.passenger_count}</td>
                    <td className="numeric">{format_money(booking.total)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </TableWrapper>
      ) : null}
    </div>
  );
}
