import { Link } from "react-router-dom";
import { SkeletonLines } from "../components/common/skeleton";
import { EmptyState, ErrorState } from "../components/common/state_blocks";
import { TableWrapper } from "../components/common/table_wrapper";
import { booking_service } from "../services/booking_service";
import { use_async_data } from "../shared/hooks/use_async_data";
import { format_date_time, format_money, title_case } from "../shared/utils/format_utils";

export function BookingsPage() {
  const { status, data, error, reload } = use_async_data(booking_service.list);
  return (
    <div className="stack">
      <h1>My Bookings</h1>
      {!data && status === "loading" ? <SkeletonLines lines={4} label="Loading Your Bookings" /> : null}
      {!data && status === "error" ? <ErrorState message={error?.message ?? "Could Not Load Your Bookings"} on_retry={reload} /> : null}
      {data && data.length === 0 ? (
        <EmptyState title="No Bookings Yet" description="When You Book a Flight It Shows up Here." action={<Link to="/search" className="btn btn_primary">Search Flights</Link>} />
      ) : null}
      {data && data.length > 0 ? (
        <TableWrapper label="My Bookings">
          <table>
            <thead>
              <tr>
                <th>Booking</th>
                <th>Trip</th>
                <th>Departs</th>
                <th>Status</th>
                <th className="numeric">Passengers</th>
                <th className="numeric">Total</th>
              </tr>
            </thead>
            <tbody>
              {data.map((booking) => {
                const first = booking.legs[0];
                const trip = booking.legs.map((leg) => `${leg.origin} to ${leg.destination}`).join(", ");
                return (
                  <tr key={booking.id}>
                    <td>
                      <Link to={`/bookings/${booking.id}`} aria-label={`Open Booking ${booking.pnr}`}>
                        <strong>{booking.pnr}</strong>
                      </Link>
                    </td>
                    <td title={trip}>{trip}</td>
                    <td>{first ? format_date_time(first.departure_at, "UTC") : "None"}</td>
                    <td><span className="status_badge">{title_case(booking.status)}</span></td>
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
