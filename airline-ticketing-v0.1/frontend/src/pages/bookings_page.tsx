import { useState } from "react";
import { Icon } from "../components/common/icon";
import { Link, useNavigate } from "react-router-dom";
import { CancelModal } from "../components/booking/cancel_modal";
import { Button, IconButton } from "../components/common/button";
import { use_toast } from "../components/common/toast_provider";
import { error_message_from } from "../shared/utils/form_utils";
import type { BookingDetail } from "../types/booking_types";
import { SkeletonLines } from "../components/common/skeleton";
import { EmptyState, ErrorState } from "../components/common/state_blocks";
import { TableWrapper } from "../components/common/table_wrapper";
import { booking_service } from "../services/booking_service";
import { use_async_data } from "../shared/hooks/use_async_data";
import { format_date_time, format_money, title_case } from "../shared/utils/format_utils";

export function BookingsPage() {
  const { status, data, error, reload } = use_async_data(booking_service.list);
  const navigate = useNavigate();
  const toast = use_toast();
  const [cancelling, set_cancelling] = useState<BookingDetail | null>(null);
  const [loading_id, set_loading_id] = useState<number | null>(null);

  // the cancel dialog needs the tickets, so the booking is loaded first
  const start_cancel = async (id: number) => {
    set_loading_id(id);
    try {
      set_cancelling(await booking_service.get(id));
    } catch (caught) {
      toast.show(error_message_from(caught), "error");
    } finally {
      set_loading_id(null);
    }
  };
  return (
    <div className="stack">
      <h1>My Bookings</h1>
      {!data && status === "loading" ? <SkeletonLines lines={4} label="Loading Your Bookings" /> : null}
      {!data && status === "error" ? <ErrorState message={error?.message ?? "Could Not Load Your Bookings"} on_retry={reload} /> : null}
      {data && data.length === 0 ? (
        <EmptyState title="No Bookings Yet" description="When You Book a Flight It Shows up Here." action={<Link to="/" className="btn btn_primary">Search Flights</Link>} />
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
                <th className="actions_col">Actions</th>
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
                    <td className="actions_col">
                      <div className="row_buttons">
                        <IconButton label={`View Booking ${booking.pnr}`} onClick={() => navigate(`/bookings/${booking.id}`)}><Icon name="eye" size={18} /></IconButton>
                        <IconButton
                          className="icon_danger"
                          label={`Cancel Booking ${booking.pnr}`}
                          onClick={() => start_cancel(booking.id)}
                          disabled={!booking.can_cancel || loading_id === booking.id}
                          aria-busy={loading_id === booking.id || undefined}
                          title={booking.can_cancel ? `Cancel Booking ${booking.pnr}` : "Departed or Not Refundable"}
                        >
                          <Icon name={loading_id === booking.id ? "spinner" : "x"} size={18} className={loading_id === booking.id ? "spinner" : undefined} />
                        </IconButton>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </TableWrapper>
      ) : null}
      {cancelling ? (
        <CancelModal
          booking={cancelling}
          onClose={() => set_cancelling(null)}
          onDone={() => {
            set_cancelling(null);
            reload();
          }}
        />
      ) : null}
    </div>
  );
}
