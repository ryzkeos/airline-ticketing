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
  { value: "departure", label: "Earliest Departure" },
  { value: "price", label: "Lowest Price" },
  { value: "duration", label: "Shortest Flight" },
];
const CLASS_FILTER = [{ value: "", label: "Any Class" }, ...SEAT_CLASSES.map((value) => ({ value, label: class_label(value) }))];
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
    <article className="card flight_card" aria-label={`Flight ${flight.flight_number}`}>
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
        {flight.airline} {flight.flight_number}, {format_date(flight.departure_at, flight.origin.timezone)}, {format_duration(flight.duration_min)}, Direct
        {delayed ? <span className="status_badge status_delayed">Delayed</span> : null}
      </p>
      <ul className="flight_card_offers" aria-label="Classes">
        {flight.offers.map((offer) => (
          <li key={offer.class}>
            {class_label(offer.class)} {format_money(offer.base_price)}
            <span className="flight_card_hint">
              {offer.available <= 5 ? `, Only ${offer.available} Left` : ""}
              {offer.is_refundable ? "" : ", Not Refundable"}
            </span>
          </li>
        ))}
      </ul>
      <div className="flight_card_action">
        <span>
          From <strong>{format_money(flight.from_price)}</strong> per Adult
        </span>
        <Button onClick={on_choose} aria-label={`Choose Flight ${flight.flight_number}`}>
          Choose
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

  const airport_options = [{ value: "", label: "Choose" }, ...(airports.data ?? []).map((airport) => ({ value: airport.code, label: `${airport.code} ${airport.city}` }))];
  const set = (key: keyof typeof form, value: string | number) => set_form((current) => ({ ...current, [key]: value }));

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const problems: string[] = [];
    if (!form.origin || !form.destination) problems.push("Choose Where You Fly From and To");
    else if (form.origin === form.destination) problems.push("The Two Airports Must Be Different");
    if (!form.date) problems.push("Choose a Departure Date");
    else if (form.date < today()) problems.push("The Departure Date Cannot Be in the Past");
    if (form.trip_type === "round_trip" && (!form.return_date || form.return_date < form.date)) problems.push("Choose a Return Date on or After the Departure Date");
    if (form.infants > form.adults) problems.push("Each Infant Needs an Adult, So Infants Cannot Be More Than Adults");
    if (form.adults + form.children < 1) problems.push("At Least One Adult Is Needed");
    if (form.adults + form.children + form.infants > 9) problems.push("A Booking Can Have at Most 9 Passengers");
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
      <h1>Search Flights</h1>
      <form className="card stack" onSubmit={submit} noValidate aria-label="Flight Search">
        {form_error ? <Banner kind="danger">{form_error}</Banner> : null}
        <div className="form_grid">
          <SelectField label="Trip" value={form.trip_type} onChange={(event) => set("trip_type", event.target.value)} options={[{ value: "one_way", label: "One Way" }, { value: "round_trip", label: "Round Trip" }]} />
          <SelectField label="From" value={form.origin} onChange={(event) => set("origin", event.target.value)} options={airport_options} />
          <SelectField label="to" value={form.destination} onChange={(event) => set("destination", event.target.value)} options={airport_options} />
          <TextField label="Departure Date" type="date" min={today()} value={form.date} onChange={(event) => set("date", event.target.value)} />
          {form.trip_type === "round_trip" ? (
            <TextField label="Return Date" type="date" min={form.date || today()} value={form.return_date} onChange={(event) => set("return_date", event.target.value)} />
          ) : null}
          <SelectField label="Adults" value={String(form.adults)} onChange={(event) => set("adults", Number(event.target.value))} options={count_options(1, 9)} />
          <SelectField label="Children (2 to 11)" value={String(form.children)} onChange={(event) => set("children", Number(event.target.value))} options={count_options(0, 8)} />
          <SelectField label="Infants (Under 2)" value={String(form.infants)} onChange={(event) => set("infants", Number(event.target.value))} options={count_options(0, 4)} />
          <SelectField label="Class" value={form.seat_class} onChange={(event) => set("seat_class", event.target.value)} options={CLASS_FILTER} />
          <SelectField label="Sort By" value={form.sort} onChange={(event) => set("sort", event.target.value)} options={SORTS} />
          <TextField label="Max Price (PHP, Optional)" inputMode="decimal" value={form.max_price} onChange={(event) => set("max_price", event.target.value)} />
          <SelectField label="Flexible Dates" value={String(form.flex)} onChange={(event) => set("flex", Number(event.target.value))} options={[{ value: "0", label: "Exact Date" }, { value: "1", label: "Plus or Minus 1 Day" }, { value: "3", label: "Plus or Minus 3 Days" }]} />
        </div>
        <div className="row_actions">
          <Button type="submit">
            <Icon name="search" size={18} />
            Search
          </Button>
        </div>
      </form>

      {leg_search ? (
        <section className="stack" aria-label="Results">
          <h2>
            {choosing_return ? "Choose Your Return Flight" : trip.trip_type === "round_trip" ? "Choose Your Outbound Flight" : "Available Flights"}: {leg_search.origin} to {leg_search.destination}
          </h2>
          {choosing_return && draft?.legs[0] ? (
            <Banner kind="info">Outbound Chosen: {draft.legs[0].flight.flight_number} on {format_date(draft.legs[0].flight.departure_at, draft.legs[0].flight.origin.timezone)}.</Banner>
          ) : null}
          {!results.data && results.status === "loading" ? <SkeletonLines lines={5} label="Searching Flights" /> : null}
          {!results.data && results.status === "error" ? <ErrorState title="Search Failed" message={results.error?.message ?? "Could Not Search Flights"} on_retry={results.reload} /> : null}
          {results.data && results.data.length === 0 ? (
            <EmptyState title="No Flights Found" description="Try Other Dates, Turn on Flexible Dates, or Remove the Class and Price Filters." />
          ) : null}
          {results.data?.map((flight) => <FlightCard key={flight.id} flight={flight} on_choose={() => choose(flight)} />)}
        </section>
      ) : null}
    </div>
  );
}
