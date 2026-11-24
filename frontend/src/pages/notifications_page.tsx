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
        <h1>notifications</h1>
        <Button variant="secondary" onClick={read_all} disabled={unread === 0}>
          mark all as read
        </Button>
      </div>
      {!data && status === "loading" ? <SkeletonLines lines={4} label="loading notifications" /> : null}
      {!data && status === "error" ? <ErrorState message={error?.message ?? "could not load notifications"} on_retry={reload} /> : null}
      {data && data.length === 0 ? <EmptyState title="no notifications" description="delays, cancellations and booking updates show up here." /> : null}
      {data && data.length > 0 ? (
        <ul className="stack" aria-label="notifications">
          {data.map((item) => (
            <li key={item.id} className="card">
              <p>
                {item.read ? null : <span className="status_badge">new</span>} {item.body}
              </p>
              <small>{format_date_time(item.created_at, "UTC")} (utc)</small>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
