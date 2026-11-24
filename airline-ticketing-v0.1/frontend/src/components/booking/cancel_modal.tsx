import { useEffect, useState } from "react";
import { Banner } from "../common/banner";
import { Button } from "../common/button";
import { Modal } from "../common/modal";
import { SkeletonLines } from "../common/skeleton";
import { use_toast } from "../common/toast_provider";
import { booking_service } from "../../services/booking_service";
import { error_message_from } from "../../shared/utils/form_utils";
import { format_money } from "../../shared/utils/format_utils";
import type { BookingDetail, RefundPreview } from "../../types/booking_types";

const RULE_TEXT: Record<string, string> = {
  refundable: "refundable fare: part of the fare, minus the change fee",
  not_refundable: "non refundable fare: only taxes come back",
  full: "full refund",
};

interface Props {
  booking: BookingDetail;
  onClose: () => void;
  onDone: (booking: BookingDetail) => void;
}

/** the passenger picks tickets, sees what would be refunded, and confirms. nothing changes before the last button. */
export function CancelModal({ booking, onClose, onDone }: Props) {
  const toast = use_toast();
  const active = booking.tickets.filter((ticket) => ticket.status === "booked" || ticket.status === "checked_in");
  const [chosen, set_chosen] = useState<number[]>(active.map((ticket) => ticket.id));
  const [preview, set_preview] = useState<RefundPreview | null>(null);
  const [error, set_error] = useState<string | null>(null);
  const [saving, set_saving] = useState(false);

  useEffect(() => {
    if (chosen.length === 0) {
      set_preview(null);
      return;
    }
    let cancelled = false;
    set_preview(null);
    set_error(null);
    booking_service
      .cancel_preview(booking.id, chosen)
      .then((result) => !cancelled && set_preview(result))
      .catch((caught: unknown) => !cancelled && set_error(error_message_from(caught)));
    return () => {
      cancelled = true;
    };
  }, [booking.id, chosen]);

  const toggle = (id: number) => set_chosen((current) => (current.includes(id) ? current.filter((item) => item !== id) : [...current, id]));
  const person = (passenger_id: number) => booking.passengers.find((item) => item.id === passenger_id);

  const confirm = async () => {
    if (saving || chosen.length === 0) return;
    set_saving(true);
    try {
      const result = await booking_service.cancel(booking.id, chosen);
      toast.show(`cancelled. refund ${format_money(result.total)}`, "success");
      onDone(result.booking);
    } catch (caught) {
      set_error(error_message_from(caught));
    } finally {
      set_saving(false);
    }
  };

  return (
    <Modal
      open
      title="cancel tickets"
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            keep my tickets
          </Button>
          <Button variant="danger" onClick={confirm} loading={saving} disabled={chosen.length === 0 || !preview}>
            confirm cancellation
          </Button>
        </>
      }
    >
      <div className="stack">
        <fieldset className="stack">
          <legend>choose the tickets to cancel</legend>
          {active.map((ticket) => {
            const owner = person(ticket.passenger_id);
            return (
              <label key={ticket.id} className="check_row">
                <input type="checkbox" checked={chosen.includes(ticket.id)} onChange={() => toggle(ticket.id)} />
                {owner?.first_name} {owner?.last_name}, {ticket.flight_number}, {ticket.seat_label ?? "infant"}
              </label>
            );
          })}
        </fieldset>
        <p>an infant is cancelled together with the adult they travel with.</p>
        {error ? <Banner kind="danger">{error}</Banner> : null}
        {chosen.length > 0 && !preview && !error ? <SkeletonLines lines={3} label="working out your refund" /> : null}
        {preview ? (
          <section aria-label="refund preview" className="stack">
            <ul>
              {preview.lines.map((line) => (
                <li key={line.ticket_id}>
                  {line.passenger_name}, {line.flight_number}: <strong>{format_money(line.refund)}</strong>
                  <span className="flight_card_hint"> ({RULE_TEXT[line.rule]})</span>
                </li>
              ))}
            </ul>
            <p>
              total refund: <strong>{format_money(preview.total)}</strong>. this is a simulated refund. seat extras and booking fees are not refunded.
            </p>
          </section>
        ) : null}
      </div>
    </Modal>
  );
}
