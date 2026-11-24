import { useMemo, useState, type FormEvent } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { Banner } from "../components/common/banner";
import { Button } from "../components/common/button";
import { Icon } from "../components/common/icon";
import { SelectField } from "../components/common/select_field";
import { SkeletonLines } from "../components/common/skeleton";
import { EmptyState, ErrorState } from "../components/common/state_blocks";
import { TextField } from "../components/common/text_field";
import { flight_service } from "../services/flight_service";
import { use_async_data } from "../shared/hooks/use_async_data";
import { format_date, format_duration, format_money, format_time } from "../shared/utils/format_utils";
import { use_booking_draft, type TripType } from "../state/booking_draft";
import { SEAT_CLASSES, class_label } from "../types/seat_types";
import type { SearchFlight, SearchParams } from "../types/search_types";

const SORTS = [
  { value: "departure", label: "earliest departure" },
  { value: "price", label: "lowest price" },
  { value: "duration", label: "shortest flight" },
];
const CLASS_FILTER = [{ value: "", label: "any class" }, ...SEAT_CLASSES.map((value) => ({ value, label: class_label(value) }))];
const count_options = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, index) => ({ value: String(from + index), label: String(from + index) }));
const today = () => new Date().toISOString().slice(0, 10);

/** the trip the form describes, read from the address so a result page can be shared or reloaded. */
function read_trip(params: URLSearchParams) {
  const number = (key: string, fallback: number) => {
    const text = params.get(key);
    const value = Number(text);
    return text !== null && text !== "" && Number.isInteger(value) && value >= 0 ? value : fallback;
  };
  return {
    trip_type: (params.get("trip_type") === "round_trip" ? "round_trip" : "one_way") as TripType,
    origin: params.get("origin") ?? "",
    destination: params.get("destination") ?? "",
    date: params.get("date") ?? "",
    return_date: params.get("return_date") ?? "",
    adults: number("adults", 1),
    children: number("children", 0),
    infants: number("infants", 0),
    seat_class: params.get("seat_class") ?? "",
    sort: params.get("sort") ?? "departure",
    max_price: params.get("max_price") ?? "",
    flex: number("flex", 0),
  };
}

function FlightCard({ flight, on_choose }: { flight: SearchFlight; on_choose: () => void }) {
  const delayed = flight.status === "delayed";
  return (
    <article className="card flight_card" aria-label={`flight ${flight.flight_number}`}>
      <div className="flight_card_times">
        <div>
          <strong>{format_time(flight.departure_at, flight.origin.timezone)}</strong>
          <span> {flight.origin.code}</span>
        </div>
        <div className="flight_card_line" aria-hidden="true">
          <Icon name="plane" size={18} />
        </div>
        <div>
          <strong>{format_time(flight.arrival_at, flight.destination.timezone)}</strong>
          <span> {flight.destination.code}</span>
        </div>
      </div>
      <p className="flight_card_meta">
        {flight.airline} {flight.flight_number}, {format_date(flight.departure_at, flight.origin.timezone)}, {format_duration(flight.duration_min)}, direct
        {delayed ? <span className="status_badge status_delayed">delayed</span> : null}
      </p>
      <ul className="flight_card_offers" aria-label="classes">
        {flight.offers.map((offer) => (
          <li key={offer.class}>
            {class_label(offer.class)} {format_money(offer.base_price)}
            <span className="flight_card_hint">
              {offer.available <= 5 ? `, only ${offer.available} left` : ""}
              {offer.is_refundable ? "" : ", not refundable"}
            </span>
          </li>
        ))}
      </ul>
      <div className="flight_card_action">
        <span>
          from <strong>{format_money(flight.from_price)}</strong> per adult
        </span>
        <Button onClick={on_choose} aria-label={`choose flight ${flight.flight_number}`}>
          choose
        </Button>
      </div>
    </article>
  );
}

export function SearchPage() {
  const [params, set_params] = useSearchParams();
  const navigate = useNavigate();
  const { draft, start, set_leg_flight } = use_booking_draft();
  const trip = useMemo(() => read_trip(params), [params]);
  const searched = trip.origin !== "" && trip.destination !== "" && trip.date !== "";

  // form fields, filled from the address
  const [form, set_form] = useState(trip);
  const [form_error, set_form_error] = useState<string | null>(null);
  const airports = use_async_data(flight_service.airports);

  // on a round trip, the second step searches the way back
  const choosing_return = trip.trip_type === "round_trip" && draft !== null && draft.legs.length === 1;
  const leg_search: SearchParams | null = searched
    ? {
        origin: choosing_return ? trip.destination : trip.origin,
        destination: choosing_return ? trip.origin : trip.destination,
        date: choosing_return ? trip.return_date : trip.date,
        seat_class: trip.seat_class,
        passengers: trip.adults + trip.children,
        max_price: trip.max_price,
        sort: trip.sort,
        flex: trip.flex,
      }
    : null;
  const results = use_async_data(
    () => (leg_search ? flight_service.search(leg_search) : Promise.resolve([] as SearchFlight[])),
    [JSON.stringify(leg_search)],
  );

  const airport_options = [{ value: "", label: "choose" }, ...(airports.data ?? []).map((airport) => ({ value: airport.code, label: `${airport.code} ${airport.city}` }))];
  const set = (key: keyof typeof form, value: string | number) => set_form((current) => ({ ...current, [key]: value }));

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const problems: string[] = [];
    if (!form.origin || !form.destination) problems.push("choose where you fly from and to");
    else if (form.origin === form.destination) problems.push("the two airports must be different");
    if (!form.date) problems.push("choose a departure date");
    else if (form.date < today()) problems.push("the departure date cannot be in the past");
    if (form.trip_type === "round_trip" && (!form.return_date || form.return_date < form.date)) problems.push("choose a return date on or after the departure date");
    if (form.infants > form.adults) problems.push("each infant needs an adult, so infants cannot be more than adults");
    if (form.adults + form.children < 1) problems.push("at least one adult is needed");
    if (form.adults + form.children + form.infants > 9) problems.push("a booking can have at most 9 passengers");
    set_form_error(problems.length > 0 ? problems.join(". ") : null);
    if (problems.length > 0) return;

    const next = new URLSearchParams({
      trip_type: form.trip_type, origin: form.origin, destination: form.destination, date: form.date,
      adults: String(form.adults), children: String(form.children), infants: String(form.infants), sort: form.sort, flex: String(form.flex),
    });
    if (form.trip_type === "round_trip") next.set("return_date", form.return_date);
    if (form.seat_class) next.set("seat_class", form.seat_class);
    if (form.max_price.trim()) next.set("max_price", form.max_price.trim());
    // a new search starts a new trip
    start(form.trip_type, { adults: form.adults, children: form.children, infants: form.infants });
    set_params(next);
  };

  const choose = (flight: SearchFlight) => {
    const index = choosing_return ? 1 : 0;
    // an old draft may belong to another search, so a first choice always starts fresh
    if (!draft || (index === 0 && draft.legs.length > 0) || draft.trip_type !== trip.trip_type) {
      start(trip.trip_type, { adults: trip.adults, children: trip.children, infants: trip.infants });
    }
    set_leg_flight(index, flight);
    if (trip.trip_type === "round_trip" && index === 0) return;
    navigate(`/flights/${index === 1 ? draft?.legs[0]?.flight.id : flight.id}/seats?leg=0`);
  };

  return (
    <div className="stack">
      <h1>search flights</h1>
      <form className="card stack" onSubmit={submit} noValidate aria-label="flight search">
        {form_error ? <Banner kind="danger">{form_error}</Banner> : null}
        <div className="form_grid">
          <SelectField label="trip" value={form.trip_type} onChange={(event) => set("trip_type", event.target.value)} options={[{ value: "one_way", label: "one way" }, { value: "round_trip", label: "round trip" }]} />
          <SelectField label="from" value={form.origin} onChange={(event) => set("origin", event.target.value)} options={airport_options} />
          <SelectField label="to" value={form.destination} onChange={(event) => set("destination", event.target.value)} options={airport_options} />
          <TextField label="departure date" type="date" min={today()} value={form.date} onChange={(event) => set("date", event.target.value)} />
          {form.trip_type === "round_trip" ? (
            <TextField label="return date" type="date" min={form.date || today()} value={form.return_date} onChange={(event) => set("return_date", event.target.value)} />
          ) : null}
          <SelectField label="adults" value={String(form.adults)} onChange={(event) => set("adults", Number(event.target.value))} options={count_options(1, 9)} />
          <SelectField label="children (2 to 11)" value={String(form.children)} onChange={(event) => set("children", Number(event.target.value))} options={count_options(0, 8)} />
          <SelectField label="infants (under 2)" value={String(form.infants)} onChange={(event) => set("infants", Number(event.target.value))} options={count_options(0, 4)} />
          <SelectField label="class" value={form.seat_class} onChange={(event) => set("seat_class", event.target.value)} options={CLASS_FILTER} />
          <SelectField label="sort by" value={form.sort} onChange={(event) => set("sort", event.target.value)} options={SORTS} />
          <TextField label="max price (PHP, optional)" inputMode="decimal" value={form.max_price} onChange={(event) => set("max_price", event.target.value)} />
          <SelectField label="flexible dates" value={String(form.flex)} onChange={(event) => set("flex", Number(event.target.value))} options={[{ value: "0", label: "exact date" }, { value: "1", label: "plus or minus 1 day" }, { value: "3", label: "plus or minus 3 days" }]} />
        </div>
        <div className="row_actions">
          <Button type="submit">
            <Icon name="search" size={18} />
            search
          </Button>
        </div>
      </form>

      {leg_search ? (
        <section className="stack" aria-label="results">
          <h2>
            {choosing_return ? "choose your return flight" : trip.trip_type === "round_trip" ? "choose your outbound flight" : "available flights"}: {leg_search.origin} to {leg_search.destination}
          </h2>
          {choosing_return && draft?.legs[0] ? (
            <Banner kind="info">outbound chosen: {draft.legs[0].flight.flight_number} on {format_date(draft.legs[0].flight.departure_at, draft.legs[0].flight.origin.timezone)}.</Banner>
          ) : null}
          {!results.data && results.status === "loading" ? <SkeletonLines lines={5} label="searching flights" /> : null}
          {!results.data && results.status === "error" ? <ErrorState title="search failed" message={results.error?.message ?? "could not search flights"} on_retry={results.reload} /> : null}
          {results.data && results.data.length === 0 ? (
            <EmptyState title="no flights found" description="try other dates, turn on flexible dates, or remove the class and price filters." />
          ) : null}
          {results.data?.map((flight) => <FlightCard key={flight.id} flight={flight} on_choose={() => choose(flight)} />)}
        </section>
      ) : null}
    </div>
  );
}
