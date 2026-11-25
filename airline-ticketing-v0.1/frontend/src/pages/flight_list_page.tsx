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
const has_filters = (params: URLSearchParams) => ["origin", "destination", "date", "seat_class", "max_price"].some((key) => params.has(key));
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

function FlightRow({ flight, on_choose }: { flight: SearchFlight; on_choose: () => void }) {
  const delayed = flight.status === "delayed";
  const cheapest = flight.offers.reduce((best, offer) => (offer.base_price < best.base_price ? offer : best), flight.offers[0]!);
  const hints = [
    cheapest && cheapest.available <= 5 ? `Only ${cheapest.available} Left` : "",
    cheapest && !cheapest.is_refundable ? "Not Refundable" : "",
  ].filter(Boolean);
  const when = format_date(flight.departure_at, flight.origin.timezone);
  return (
    <li className="flight_row" aria-label={`Flight ${flight.flight_number}`}>
      <div className="flight_cell_id">
        <strong>{flight.flight_number}</strong>
        <small>
          {flight.airline}
          {delayed ? ", Delayed" : ""}
        </small>
      </div>
      <div className="flight_cell_route">
        <span>
          <strong>{format_time(flight.departure_at, flight.origin.timezone)}</strong> {flight.origin.code}
        </span>
        <Icon name="arrow_right" size={16} className="flight_arrow" />
        <span>
          <strong>{format_time(flight.arrival_at, flight.destination.timezone)}</strong> {flight.destination.code}
        </span>
      </div>
      <div className="flight_cell_when">
        <span>{when}</span>
        <small>{format_duration(flight.duration_min)}, Direct</small>
      </div>
      <div className="flight_cell_price">
        <span>
          From <strong>{format_money(flight.from_price)}</strong>
        </span>
        <small>
          {cheapest ? class_label(cheapest.class) : ""}
          {hints.length > 0 ? `, ${hints.join(", ")}` : ""}
        </small>
      </div>
      <Button onClick={on_choose} aria-label={`Choose Flight ${flight.flight_number}`}>
        Choose
      </Button>
    </li>
  );
}

export function FlightListPage() {
  const [params, set_params] = useSearchParams();
  const navigate = useNavigate();
  const { draft, start, set_leg_flight } = use_booking_draft();
  const trip = useMemo(() => read_trip(params), [params]);
  const text = params.get("q") ?? "";

  // the search box and the filter fields, both filled from the address
  const [query_text, set_query_text] = useState(text);
  const [form, set_form] = useState(trip);
  const [form_error, set_form_error] = useState<string | null>(null);
  const [filters_open, set_filters_open] = useState(has_filters(params));
  const airports = use_async_data(flight_service.airports);

  // on a round trip, the second step searches the way back
  const choosing_return = trip.trip_type === "round_trip" && draft !== null && draft.legs.length === 1;
  const leg_search: SearchParams = {
    q: choosing_return ? "" : text,
    origin: choosing_return ? trip.destination : trip.origin,
    destination: choosing_return ? trip.origin : trip.destination,
    date: choosing_return ? trip.return_date : trip.date,
    seat_class: trip.seat_class,
    passengers: trip.adults + trip.children,
    max_price: trip.max_price,
    sort: trip.sort,
    flex: trip.flex,
  };
  const results = use_async_data(() => flight_service.search(leg_search), [JSON.stringify(leg_search)]);

  const airport_options = [{ value: "", label: "Any" }, ...(airports.data ?? []).map((airport) => ({ value: airport.code, label: `${airport.code} ${airport.city}` }))];
  const set = (key: keyof typeof form, value: string | number) => set_form((current) => ({ ...current, [key]: value }));

  const apply = (event: FormEvent) => {
    event.preventDefault();
    const problems: string[] = [];
    const round = form.trip_type === "round_trip";
    if (round && (!form.origin || !form.destination)) problems.push("Choose Where You Fly From and To for a Round Trip");
    else if (form.origin && form.origin === form.destination) problems.push("The Two Airports Must Be Different");
    if (round && !form.date) problems.push("Choose a Departure Date");
    else if (form.date && form.date < today()) problems.push("The Departure Date Cannot Be in the Past");
    if (round && (!form.return_date || form.return_date < form.date)) problems.push("Choose a Return Date on or After the Departure Date");
    if (form.infants > form.adults) problems.push("Each Infant Needs an Adult, So Infants Cannot Be More Than Adults");
    if (form.adults + form.children < 1) problems.push("At Least One Adult Is Needed");
    if (form.adults + form.children + form.infants > 9) problems.push("A Booking Can Have at Most 9 Passengers");
    set_form_error(problems.length > 0 ? problems.join(". ") : null);
    if (problems.length > 0) return;
    write_address({ ...form });
    // a new search starts a new trip
    start(form.trip_type, { adults: form.adults, children: form.children, infants: form.infants });
  };

  /** puts the search box text and the given filters in the address */
  const write_address = (values: typeof form) => {
    const next = new URLSearchParams({
      trip_type: values.trip_type, adults: String(values.adults), children: String(values.children), infants: String(values.infants),
      sort: values.sort, flex: String(values.flex),
    });
    if (values.origin) next.set("origin", values.origin);
    if (values.destination) next.set("destination", values.destination);
    if (values.date) next.set("date", values.date);
    if (values.trip_type === "round_trip") next.set("return_date", values.return_date);
    if (values.seat_class) next.set("seat_class", values.seat_class);
    if (values.max_price.trim()) next.set("max_price", values.max_price.trim());
    if (query_text.trim()) next.set("q", query_text.trim());
    set_params(next);
  };

  const search_text = (event: FormEvent) => {
    event.preventDefault();
    write_address(trip);
  };

  const clear_filters = () => {
    const fresh = read_trip(new URLSearchParams());
    set_form(fresh);
    set_form_error(null);
    write_address(fresh);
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
    <div className="flights_home">
      <form className="search_bar" onSubmit={search_text} role="search" aria-label="Flight Search">
        <div className="search_box">
          <input
            type="search"
            aria-label="Search Flights"
            placeholder="Search Flight, City, or Airport"
            value={query_text}
            onChange={(event) => set_query_text(event.target.value)}
          />
          <button type="submit" className="icon_btn" aria-label="Search">
            <Icon name="search" size={20} />
          </button>
        </div>
        <button
          type="button"
          className="icon_btn filter_toggle"
          aria-label="Filters"
          aria-expanded={filters_open}
          aria-controls="flight_filters"
          onClick={() => set_filters_open((current) => !current)}
        >
          <Icon name="filter" size={20} />
        </button>
      </form>

      {filters_open ? (
        <form className="filter_panel" id="flight_filters" onSubmit={apply} noValidate aria-label="Flight Filters">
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
            <Button type="submit">Apply Filters</Button>
            <Button type="button" variant="secondary" onClick={clear_filters}>
              Clear
            </Button>
          </div>
        </form>
      ) : null}

      <section className="stack" aria-label="Flights">
        {choosing_return ? (
          <>
            <h2>
              Choose Your Return Flight: {leg_search.origin} to {leg_search.destination}
            </h2>
            {draft?.legs[0] ? <Banner kind="info">Outbound Chosen: {draft.legs[0].flight.flight_number} on {format_date(draft.legs[0].flight.departure_at, draft.legs[0].flight.origin.timezone)}.</Banner> : null}
          </>
        ) : trip.trip_type === "round_trip" ? (
          <h2>Choose Your Outbound Flight: {leg_search.origin} to {leg_search.destination}</h2>
        ) : null}
        {!results.data && results.status === "loading" ? <SkeletonLines lines={5} label="Loading Flights" /> : null}
        {!results.data && results.status === "error" ? <ErrorState title="Search Failed" message={results.error?.message ?? "Could Not Load Flights"} on_retry={results.reload} /> : null}
        {results.data && results.data.length === 0 ? (
          <EmptyState title="No Flights Found" description="Try Other Words, Other Dates, or Remove Some Filters." />
        ) : null}
        {results.data && results.data.length > 0 ? (
          <div className="flight_list_scroll">
            <ul className="flight_list" aria-label="Available Flights">
              {results.data.map((flight) => (
                <FlightRow key={flight.id} flight={flight} on_choose={() => choose(flight)} />
              ))}
            </ul>
          </div>
        ) : null}
      </section>
    </div>
  );
}
