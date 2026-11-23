import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { Banner } from "../components/common/banner";
import { Button } from "../components/common/button";
import { SkeletonLines } from "../components/common/skeleton";
import { EmptyState, ErrorState } from "../components/common/state_blocks";
import { use_toast } from "../components/common/toast_provider";
import { SeatLegend, SeatMap } from "../components/seat_map/seat_map";
import { flight_service } from "../services/flight_service";
import { use_async_data } from "../shared/hooks/use_async_data";
import { error_message_from } from "../shared/utils/form_utils";
import { format_date_time, format_money } from "../shared/utils/format_utils";
import { use_booking_draft } from "../state/booking_draft";
import { class_label, type SeatClass, type SeatMapCell } from "../types/seat_types";

/** mm:ss left until an iso time. never below zero. */
function time_left(expires_at: string | null, now: number): number {
  return expires_at ? Math.max(0, Math.floor((new Date(expires_at).getTime() - now) / 1000)) : 0;
}
const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;

export function SeatSelectionPage() {
  const { id } = useParams();
  const flight_id = Number(id);
  const [query] = useSearchParams();
  const leg = Number(query.get("leg") ?? 0);
  const navigate = useNavigate();
  const toast = use_toast();
  const { draft, set_leg_seats } = use_booking_draft();

  const info = use_async_data(() => flight_service.get(flight_id), [flight_id]);
  const seats = use_async_data(() => flight_service.seats(flight_id), [flight_id]);
  const [selected, set_selected] = useState<string[]>([]);
  const [expires_at, set_expires_at] = useState<string | null>(null);
  const [busy, set_busy] = useState(false);
  const [now, set_now] = useState(() => Date.now());
  const loaded_holds = useRef(false);

  const need = draft ? draft.passengers.adults + draft.passengers.children : 0;
  const draft_leg = draft?.legs[leg];

  // seats this user already holds, for example after coming back to this page
  useEffect(() => {
    if (!seats.data || loaded_holds.current) return;
    loaded_holds.current = true;
    const mine = seats.data.my_holds.map((hold) => hold.label);
    set_selected(mine);
    set_expires_at(mine.length > 0 ? seats.data.my_holds.map((hold) => hold.hold_expires_at).sort()[0]! : null);
  }, [seats.data]);

  // one tick a second drives the countdown
  useEffect(() => {
    const timer = setInterval(() => set_now(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  const seconds_left = time_left(expires_at, now);
  const reload_seats = seats.reload;

  // when the timer runs out the server has already freed the seats
  useEffect(() => {
    if (expires_at && selected.length > 0 && seconds_left === 0) {
      set_selected([]);
      set_expires_at(null);
      set_leg_seats(leg, []);
      toast.show("your seat hold expired. please pick your seats again.", "info");
      reload_seats();
    }
  }, [expires_at, selected.length, seconds_left, leg, set_leg_seats, toast, reload_seats]);

  const fee_of = useCallback((label: string) => seats.data?.seat_fees[label] ?? 0, [seats.data]);
  const class_of = useMemo(() => {
    const map = new Map<string, SeatClass>();
    for (const row of seats.data?.seat_map.cells ?? []) for (const cell of row) if (cell.label && cell.class) map.set(cell.label, cell.class);
    return map;
  }, [seats.data]);
  const price_of = (label: string) => (seats.data?.base_prices[class_of.get(label) ?? "economy"] ?? 0) + fee_of(label);

  const change_selection = async (next: string[]) => {
    if (busy) return;
    set_busy(true);
    try {
      const result = await flight_service.hold_seats(flight_id, next);
      set_selected(result.held.map((seat) => seat.label));
      set_expires_at(result.held.length > 0 ? result.held.map((seat) => seat.hold_expires_at).sort()[0]! : null);
      set_leg_seats(leg, result.held.map((seat) => seat.label));
    } catch (caught) {
      toast.show(error_message_from(caught), "error");
    } finally {
      // always show what the server says, because someone else may have taken a seat
      reload_seats();
      set_busy(false);
    }
  };

  const on_seat = (cell: SeatMapCell) => {
    if (!cell.label) return;
    const label = cell.label;
    if (selected.includes(label)) return void change_selection(selected.filter((item) => item !== label));
    if (selected.length >= need) {
      toast.show(`you need ${need} seat${need === 1 ? "" : "s"}. tap a selected seat to give it up first.`, "info");
      return;
    }
    void change_selection([...selected, label]);
  };

  const next_leg = draft?.legs[leg + 1];
  const proceed = () => {
    if (next_leg) navigate(`/flights/${next_leg.flight.id}/seats?leg=${leg + 1}`);
    else navigate("/booking");
  };

  if (!draft || !draft_leg || draft_leg.flight.id !== flight_id) {
    return (
      <EmptyState
        title="start with a search"
        description="choose a flight from the search results first, so we know how many seats you need."
        action={<Link to="/search" className="btn btn_primary">search flights</Link>}
      />
    );
  }

  const flight = info.data;
  const total = selected.reduce((sum, label) => sum + price_of(label), 0);
  const ready = selected.length === need;

  return (
    <div className="stack">
      <h1>choose your seats</h1>
      {!flight && info.status === "loading" ? <SkeletonLines lines={2} label="loading the flight" /> : null}
      {!flight && info.status === "error" ? <ErrorState message={info.error?.message ?? "could not load the flight"} on_retry={info.reload} /> : null}
      {flight ? (
        <p>
          {flight.airline} {flight.flight_number}, {flight.origin.code} to {flight.destination.code}, departs {format_date_time(flight.departure_at, flight.origin.timezone)}
          {draft.trip_type === "round_trip" ? ` (${leg === 0 ? "outbound" : "return"})` : ""}
        </p>
      ) : null}

      <Banner kind="info">
        pick {need} seat{need === 1 ? "" : "s"}
        {draft.passengers.infants > 0 ? `. ${draft.passengers.infants} infant${draft.passengers.infants === 1 ? "" : "s"} travel on an adult's lap and need no seat` : ""}. seats are held for {seats.data?.hold_minutes ?? 10} minutes.
      </Banner>

      {selected.length > 0 ? (
        <p role="timer" aria-label="time left to hold your seats" className="hold_timer">
          seats held for {clock(seconds_left)}
        </p>
      ) : null}

      {!seats.data && seats.status === "loading" ? <SkeletonLines lines={6} label="loading the seat map" /> : null}
      {!seats.data && seats.status === "error" ? <ErrorState message={seats.error?.message ?? "could not load the seat map"} on_retry={seats.reload} /> : null}
      {seats.data ? (
        <>
          <SeatMap map={seats.data.seat_map} label="seat map" on_seat_select={on_seat} selected={new Set(selected)} />
          <SeatLegend show_selected />
          <ul className="seat_classes" aria-label="class prices">
            {Object.entries(seats.data.base_prices).map(([seat_class, price]) => (
              <li key={seat_class}>
                {class_label(seat_class as SeatClass)}: {format_money(price)} per adult, plus seat extras
              </li>
            ))}
          </ul>
        </>
      ) : null}

      <section className="card stack" aria-label="your seats">
        <h2>your seats</h2>
        {selected.length === 0 ? <p>no seats picked yet.</p> : null}
        <ul>
          {selected.map((label) => (
            <li key={label}>
              seat {label}, {class_label(class_of.get(label))}, {format_money(price_of(label))}
              {fee_of(label) > 0 ? ` (includes ${format_money(fee_of(label))} seat extra)` : ""}
            </li>
          ))}
        </ul>
        <p>
          seats subtotal for adults: <strong>{format_money(total)}</strong>. children pay 75% and infants 10% of the fare, which the booking step works out.
        </p>
        <div className="row_actions">
          <Link to="/search" className="btn btn_secondary">
            back to search
          </Link>
          <Button onClick={proceed} disabled={!ready || busy}>
            {next_leg ? "next: choose seats for the return flight" : "continue to passenger details"}
          </Button>
        </div>
        {!ready ? <p>pick {need - selected.length} more seat{need - selected.length === 1 ? "" : "s"} to continue.</p> : null}
      </section>
    </div>
  );
}
