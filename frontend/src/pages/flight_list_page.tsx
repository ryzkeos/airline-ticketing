import { useMemo, useState, type FormEvent } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { Banner } from "../components/common/banner";
import { Button } from "../components/common/button";
import { Icon } from "../components/common/icon";
import { SelectField } from "../components/common/select_field";
import { Skeleton } from "../components/common/skeleton";
import { EmptyState, ErrorState } from "../components/common/state_blocks";
import { DateField } from "../components/common/date_field";
import { TextField } from "../components/common/text_field";
import { flight_service } from "../services/flight_service";
import { use_async_data } from "../shared/hooks/use_async_data";
import { MISSING, format_date, format_duration, format_money, format_time } from "../shared/utils/format_utils";
import { use_auth } from "../state/auth_context";
import { use_booking_draft, type TripType } from "../state/booking_draft";
import { SEAT_CLASSES, class_label, type SeatClass } from "../types/seat_types";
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

/** short phrases that describe the active search, shown above the results. */
function active_chips(trip: ReturnType<typeof read_trip>, text: string): string[] {
  const day = (value: string) => format_date(`${value}T12:00:00Z`, "UTC");
  const chips: string[] = [];
  if (text.trim()) chips.push(`"${text.trim()}"`);
  if (trip.origin && trip.destination) chips.push(`${trip.origin} to ${trip.destination}`);
  else if (trip.origin) chips.push(`From ${trip.origin}`);
  else if (trip.destination) chips.push(`To ${trip.destination}`);
  if (trip.trip_type === "round_trip") chips.push("Round Trip");
  if (trip.date && day(trip.date) !== MISSING) chips.push(day(trip.date));
  if (trip.trip_type === "round_trip" && trip.return_date && day(trip.return_date) !== MISSING) chips.push(`Back ${day(trip.return_date)}`);
  if (trip.flex > 0) chips.push(`Plus or Minus ${trip.flex} ${trip.flex === 1 ? "Day" : "Days"}`);
  if (trip.seat_class) chips.push(class_label(trip.seat_class as SeatClass));
  const passengers = trip.adults + trip.children + trip.infants;
  if (passengers > 1) chips.push(`${passengers} Passengers`);
  const max_price = Number(trip.max_price);
  if (trip.max_price.trim() && Number.isFinite(max_price) && max_price > 0) chips.push(`Under ${format_money(Math.round(max_price * 100))}`);
  return chips;
}

const SORT_PILLS = [
  { value: "departure", label: "Earliest" },
  { value: "price", label: "Lowest Price" },
  { value: "duration", label: "Shortest" },
];

function greeting(name: string): string {
  const hour = new Date().getHours();
  const part = hour < 12 ? "Good Morning" : hour < 18 ? "Good Afternoon" : "Good Evening";
  return name ? `${part}, ${name}` : part;
}

/** one pick per destination in the results, with the lowest price, so a trip can start from a place. */
function destinations_of(flights: SearchFlight[]) {
  const found = new Map<string, { code: string; city: string; from_price: number }>();
  for (const flight of flights) {
    const current = found.get(flight.destination.code);
    if (!current || flight.from_price < current.from_price) found.set(flight.destination.code, { code: flight.destination.code, city: flight.destination.city, from_price: flight.from_price });
  }
  return [...found.values()].slice(0, 8);
}

function FlightCard({ flight, on_choose, badges = [] }: { flight: SearchFlight; on_choose: () => void; badges?: string[] }) {
  const delayed = flight.status === "delayed";
  const cheapest = flight.offers.reduce((best, offer) => (offer.base_price < best.base_price ? offer : best), flight.offers[0]!);
  const when = format_date(flight.departure_at, flight.origin.timezone);
  const next_day = format_date(flight.arrival_at, flight.destination.timezone) !== when;
  const few_left = cheapest !== undefined && cheapest.available <= 5;
  const not_refundable = cheapest !== undefined && !cheapest.is_refundable;
  return (
    <li className="flight_card" aria-label={`Flight ${flight.flight_number}`}>
      <div className="flight_card_main">
        <div className="flight_card_head">
          <strong className="flight_card_number">{flight.flight_number}</strong>
          {delayed ? <span className="status_badge status_delayed">Delayed</span> : null}
          <span className="flight_card_date">{when}</span>
        </div>
        <div className="flight_card_route">
          <div className="flight_stop">
            <strong className="flight_time">{format_time(flight.departure_at, flight.origin.timezone)}</strong>
            <span className="flight_code">{flight.origin.code}</span>
            <small className="flight_city">{flight.origin.city}</small>
          </div>
          <div className="flight_path">
            <span className="flight_path_label">{format_duration(flight.duration_min)}</span>
            <span className="flight_path_line">
              <Icon name="plane" size={18} />
            </span>
            <small>Direct</small>
          </div>
          <div className="flight_stop flight_stop_end">
            <strong className="flight_time">{format_time(flight.arrival_at, flight.destination.timezone)}</strong>
            <span className="flight_code">{flight.destination.code}</span>
            <small className="flight_city">{flight.destination.city}</small>
            {next_day ? <small className="flight_next_day">Next Day</small> : null}
          </div>
        </div>
        {cheapest || few_left || not_refundable || badges.length > 0 ? (
          <div className="flight_tags">
            {cheapest ? <span className="flight_tag">{class_label(cheapest.class)}</span> : null}
            {badges.map((badge) => (
              <span key={badge} className="flight_tag flight_tag_good">
                {badge}
              </span>
            ))}
            {few_left ? <span className="flight_tag flight_tag_warning">Only {cheapest!.available} Left</span> : null}
            {not_refundable ? <span className="flight_tag flight_tag_warning">Not Refundable</span> : null}
          </div>
        ) : null}
      </div>
      <div className="flight_card_side">
        <div className="flight_price">
          <small>From</small>
          <strong>{format_money(flight.from_price)}</strong>
        </div>
        <Button onClick={on_choose} aria-label={`Choose Flight ${flight.flight_number}`}>
          Choose
        </Button>
      </div>
    </li>
  );
}

function FlightCardsSkeleton() {
  return (
    <div role="status" aria-live="polite" className="flight_list">
      <span className="visually_hidden">Loading Flights</span>
      {Array.from({ length: 4 }, (_, index) => (
        <div key={index} className="flight_card flight_card_skeleton" aria-hidden="true">
          <div className="flight_card_main">
            <Skeleton width="35%" />
            <Skeleton height="2.5rem" />
            <Skeleton width="45%" />
          </div>
          <div className="flight_card_side">
            <Skeleton width="6rem" height="1.5rem" />
            <Skeleton width="6rem" height="2.75rem" />
          </div>
        </div>
      ))}
    </div>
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

  const { user } = use_auth();
  const chips = active_chips(trip, text);
  const destinations = results.data ? destinations_of(results.data) : [];
  const show_destinations = !choosing_return && !trip.destination && !text && destinations.length > 1;
  const compare = results.data && results.data.length > 1 ? results.data : [];
  const cheapest_id = compare.reduce<SearchFlight | null>((best, flight) => (!best || flight.from_price < best.from_price ? flight : best), null)?.id;
  const fastest_id = compare.reduce<SearchFlight | null>((best, flight) => (!best || flight.duration_min < best.duration_min ? flight : best), null)?.id;

  const pick_sort = (sort: string) => {
    set_form((current) => ({ ...current, sort }));
    write_address({ ...trip, sort });
  };
  const pick_destination = (code: string) => {
    set_form((current) => ({ ...current, destination: code }));
    write_address({ ...trip, destination: code });
  };
  const count = results.data?.length;

  return (
    <div className="flights_home">
      <section className="flights_hero" aria-labelledby="flights_hero_title">
        <Icon name="plane" size={120} className="flights_hero_plane" />
        <div className="flights_hero_text">
          <p className="flights_hero_greeting">{greeting(user?.first_name ?? "")}</p>
          <h1 id="flights_hero_title">Where To Next?</h1>
          <p>Search by Flight, City, or Airport, Then Pick Your Seats</p>
        </div>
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
            <span className="filter_toggle_text" aria-hidden="true">
              Filters
            </span>
          </button>
        </form>
      </section>

      {filters_open ? (
        <form className="filter_panel" id="flight_filters" onSubmit={apply} noValidate aria-label="Flight Filters">
          {form_error ? <Banner kind="danger">{form_error}</Banner> : null}
          <div className="form_grid">
            <SelectField label="Trip" value={form.trip_type} onChange={(event) => set("trip_type", event.target.value)} options={[{ value: "one_way", label: "One Way" }, { value: "round_trip", label: "Round Trip" }]} />
            <SelectField label="From" value={form.origin} onChange={(event) => set("origin", event.target.value)} options={airport_options} />
            <SelectField label="to" value={form.destination} onChange={(event) => set("destination", event.target.value)} options={airport_options} />
            <DateField label="Departure Date" min={today()} value={form.date} onChange={(value) => set("date", value)} />
            {form.trip_type === "round_trip" ? (
              <DateField label="Return Date" min={form.date || today()} value={form.return_date} onChange={(value) => set("return_date", value)} />
            ) : null}
            <SelectField label="Adults" value={String(form.adults)} onChange={(event) => set("adults", Number(event.target.value))} options={count_options(1, 9)} />
            <SelectField label="Children (2 to 11)" value={String(form.children)} onChange={(event) => set("children", Number(event.target.value))} options={count_options(0, 8)} />
            <SelectField label="Infants (Under 2)" value={String(form.infants)} onChange={(event) => set("infants", Number(event.target.value))} options={count_options(0, 4)} />
            <SelectField label="Class" value={form.seat_class} onChange={(event) => set("seat_class", event.target.value)} options={CLASS_FILTER} />
            <SelectField label="Sort By" value={form.sort} onChange={(event) => set("sort", event.target.value)} options={SORTS} />
            <TextField label="Max Price (PHP, Optional)" inputMode="decimal" value={form.max_price} onChange={(event) => set("max_price", event.target.value)} />
            <SelectField label="Flexible Dates" value={String(form.flex)} onChange={(event) => set("flex", Number(event.target.value))} options={[{ value: "0", label: "Exact Date" }, { value: "1", label: "Plus or Minus 1 Day" }, { value: "3", label: "Plus or Minus 3 Days" }]} />
          </div>
          <div className="row_actions row_actions_end">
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
        {show_destinations ? (
          <section className="dest_strip" aria-label="Explore Destinations">
            <h2 className="dest_title">Explore Destinations</h2>
            <div className="dest_scroll">
              <ul className="dest_list">
                {destinations.map((place) => (
                  <li key={place.code}>
                    <button type="button" className="dest_card" aria-label={`Show Flights to ${place.city}`} onClick={() => pick_destination(place.code)}>
                      <span className="dest_code">{place.code}</span>
                      <span className="dest_city">{place.city}</span>
                      <span className="dest_price">From {format_money(place.from_price)}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          </section>
        ) : null}
        <div className="results_bar">
          <p className="results_count" aria-live="polite">
            {count !== undefined ? `${count} ${count === 1 ? "Flight" : "Flights"}` : ""}
          </p>
          {chips.length > 0 ? (
            <ul className="filter_chips" aria-label="Active Search">
              {chips.map((chip) => (
                <li key={chip} className="filter_chip">
                  {chip}
                </li>
              ))}
            </ul>
          ) : null}
          <div className="sort_pills" role="group" aria-label="Sort Flights">
            {SORT_PILLS.map((pill) => (
              <button key={pill.value} type="button" className="sort_pill" aria-pressed={trip.sort === pill.value} onClick={() => pick_sort(pill.value)}>
                {pill.label}
              </button>
            ))}
          </div>
        </div>
        {!results.data && results.status === "loading" ? <FlightCardsSkeleton /> : null}
        {!results.data && results.status === "error" ? <ErrorState title="Search Failed" message={results.error?.message ?? "Could Not Load Flights"} on_retry={results.reload} /> : null}
        {results.data && results.data.length === 0 ? (
          <EmptyState title="No Flights Found" description="Try Other Words, Other Dates, or Remove Some Filters." />
        ) : null}
        {results.data && results.data.length > 0 ? (
          <ul className="flight_list" aria-label="Available Flights">
            {results.data.map((flight) => (
              <FlightCard
                key={flight.id}
                flight={flight}
                on_choose={() => choose(flight)}
                badges={[flight.id === cheapest_id ? "Cheapest" : "", flight.id === fastest_id ? "Fastest" : ""].filter(Boolean)}
              />
            ))}
          </ul>
        ) : null}
      </section>
    </div>
  );
}
