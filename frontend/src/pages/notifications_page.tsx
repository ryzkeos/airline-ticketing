import { Button } from "../components/common/button";
import { SkeletonLines } from "../components/common/skeleton";
import { EmptyState, ErrorState } from "../components/common/state_blocks";
import { use_toast } from "../components/common/toast_provider";
import { booking_service } from "../services/booking_service";
import { use_async_data } from "../shared/hooks/use_async_data";
import { error_message_from } from "../shared/utils/form_utils";
import { format_date_time } from "../shared/utils/format_utils";

export function NotificationsPage() {
  const toast = use_toast();
  const { status, data, error, reload } = use_async_data(booking_service.notifications);
  const unread = data?.filter((item) => !item.read).length ?? 0;

  const read_all = async () => {
    try {
      await booking_service.read_all_notifications();
      reload();
    } catch (caught) {
      toast.show(error_message_from(caught), "error");
    }
  };

  return (
    <div className="stack">
      <div className="page_header">
        <h1>Notifications</h1>
        <Button variant="secondary" onClick={read_all} disabled={unread === 0}>
          Mark All as Read
        </Button>
      </div>
      {!data && status === "loading" ? <SkeletonLines lines={4} label="Loading Notifications" /> : null}
      {!data && status === "error" ? <ErrorState message={error?.message ?? "Could Not Load Notifications"} on_retry={reload} /> : null}
      {data && data.length === 0 ? <EmptyState title="No Notifications" description="Delays, Cancellations and Booking Updates Show up Here." /> : null}
      {data && data.length > 0 ? (
        <ul className="stack plain_list" aria-label="Notifications">
          {data.map((item) => (
            <li key={item.id} className="card">
              <p>
                {item.read ? null : <span className="status_badge">New</span>} {item.body}
              </p>
              <small>{format_date_time(item.created_at, "UTC")} (UTC)</small>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
