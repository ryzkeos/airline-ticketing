import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { ResponsiveLabel } from "../components/common/responsive_label";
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
const MAX_PASSENGERS = 9;
const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;

export function SeatSelectionPage() {
  const { id } = useParams();
  const flight_id = Number(id);
  const [query] = useSearchParams();
  const leg = Number(query.get("leg") ?? 0);
  const navigate = useNavigate();
  const toast = use_toast();
  const { draft, set_leg_seats, set_passengers } = use_booking_draft();

  const info = use_async_data(() => flight_service.get(flight_id), [flight_id]);
  const seats = use_async_data(() => flight_service.seats(flight_id), [flight_id]);
  const [selected, set_selected] = useState<string[]>([]);
  const [expires_at, set_expires_at] = useState<string | null>(null);
  const [busy, set_busy] = useState(false);
  const [now, set_now] = useState(() => Date.now());
  const loaded_holds = useRef(false);

  // the first flight lets the traveller pick any number of seats, later flights must match it
  const infants = draft?.passengers.infants ?? 0;
  const first_leg_seats = draft?.legs[0]?.seats.length ?? 0;
  const max_seats = leg === 0 ? MAX_PASSENGERS - infants : first_leg_seats;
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
      toast.show("Your Seat Hold Expired. Please Pick Your Seats Again.", "info");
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
    if (selected.length >= max_seats) {
      toast.show(`You Can Pick ${max_seats} Seat${max_seats === 1 ? "" : "s"} for This Trip. Tap a Selected Seat to Give It up First.`, "info");
      return;
    }
    void change_selection([...selected, label]);
  };

  const next_leg = draft?.legs[leg + 1];
  const proceed = () => {
    // one passenger for every seat: children and infants from the search stay, adults fill the rest
    if (leg === 0 && draft) {
      const children = Math.min(draft.passengers.children, selected.length - 1);
      const adults = selected.length - children;
      set_passengers({ adults, children, infants: Math.min(draft.passengers.infants, adults) });
    }
    if (next_leg) navigate(`/flights/${next_leg.flight.id}/seats?leg=${leg + 1}`);
    else navigate("/booking");
  };

  if (!draft || !draft_leg || draft_leg.flight.id !== flight_id) {
    return (
      <EmptyState
        title="Start With a Search"
        description="Choose a Flight From the Search Results First, So We Know How Many Seats You Need."
        action={<Link to="/" className="btn btn_primary">Search Flights</Link>}
      />
    );
  }

  const flight = info.data;
  const total = selected.reduce((sum, label) => sum + price_of(label), 0);
  const ready = selected.length >= 1 && (leg === 0 || selected.length === max_seats);

  return (
    <div className="stack">
      <h1>Choose Your Seats</h1>
      {!flight && info.status === "loading" ? <SkeletonLines lines={2} label="Loading the Flight" /> : null}
      {!flight && info.status === "error" ? <ErrorState message={info.error?.message ?? "Could Not Load the Flight"} on_retry={info.reload} /> : null}
      {flight ? (
        <p>
          {flight.airline} {flight.flight_number}, {flight.origin.code} to {flight.destination.code}, Departs {format_date_time(flight.departure_at, flight.origin.timezone)}
          {draft.trip_type === "round_trip" ? ` (${leg === 0 ? "outbound" : "return"})` : ""}
        </p>
      ) : null}

      <Banner kind="info">
        {leg === 0
          ? `Pick One Seat for Each Passenger, Up to ${max_seats}. Every Seat Adds a Passenger on the Next Step`
          : `Pick ${max_seats} Seat${max_seats === 1 ? "" : "s"} to Match Your First Flight`}
        {draft.passengers.infants > 0 ? `. ${draft.passengers.infants} Infant${draft.passengers.infants === 1 ? "" : "s"} Travel on an Adult's Lap and Need No Seat` : ""}. Seats Are Held for {seats.data?.hold_minutes ?? 10} Minutes.
      </Banner>

      {selected.length > 0 ? (
        <p role="timer" aria-label="Time Left to Hold Your Seats" className="hold_timer">
          Seats Held for {clock(seconds_left)}
        </p>
      ) : null}

      {!seats.data && seats.status === "loading" ? <SkeletonLines lines={6} label="Loading the Seat Map" /> : null}
      {!seats.data && seats.status === "error" ? <ErrorState message={seats.error?.message ?? "Could Not Load the Seat Map"} on_retry={seats.reload} /> : null}
      {seats.data ? (
        <>
          <SeatMap map={seats.data.seat_map} label="Seat Map" on_seat_select={on_seat} selected={new Set(selected)} />
          <SeatLegend show_selected />
          <ul className="seat_classes" aria-label="Class Prices">
            {Object.entries(seats.data.base_prices).map(([seat_class, price]) => (
              <li key={seat_class}>
                {class_label(seat_class as SeatClass)}: {format_money(price)} per Adult, Plus Seat Extras
              </li>
            ))}
          </ul>
        </>
      ) : null}

      <section className="card stack" aria-label="Your Seats">
        <div className="section_head">
          <h2>Your Seats</h2>
          <span className="section_note">
            {selected.length}{leg > 0 ? ` of ${max_seats}` : ""} Picked
          </span>
        </div>
        {selected.length === 0 ? <p>No Seats Picked Yet.</p> : null}
        {selected.length > 0 ? (
          <ul className="plain_list seat_rows">
            {selected.map((label) => (
              <li key={label} className="seat_row">
                <strong>Seat {label}</strong>
                <span>{class_label(class_of.get(label))}</span>
                <span className="seat_row_price">
                  {format_money(price_of(label))}
                  {fee_of(label) > 0 ? <small> Includes {format_money(fee_of(label))} Extra</small> : null}
                </span>
              </li>
            ))}
          </ul>
        ) : null}
        <p>
          Seats Subtotal for Adults: <strong>{format_money(total)}</strong>. Children Pay 75% and Infants 10% of the Fare, Which the Booking Step Works Out.
        </p>
        {!ready && leg > 0 ? <p>Pick {max_seats - selected.length} More Seat{max_seats - selected.length === 1 ? "" : "s"} to Continue.</p> : null}
        {!ready && leg === 0 ? <p>Pick at Least One Seat to Continue.</p> : null}
        <div className="row_actions row_actions_end row_actions_split">
          <Link to="/" className="btn btn_secondary" aria-label="Back to Search">
            <ResponsiveLabel long="Back to Search" short="Back" />
          </Link>
          <Button onClick={proceed} disabled={!ready || busy} aria-label={next_leg ? "Next: Choose Seats for the Return Flight" : "Continue to Passenger Details"}>
            <ResponsiveLabel long={next_leg ? "Next: Choose Seats for the Return Flight" : "Continue to Passenger Details"} short={next_leg ? "Next" : "Continue"} />
          </Button>
        </div>
      </section>
    </div>
  );
}
