import { Link } from "react-router-dom";
import { useState, type ChangeEvent, type FormEvent } from "react";
import { Banner } from "../../components/common/banner";
import { Button, IconButton } from "../../components/common/button";
import { use_confirm } from "../../components/common/confirm_provider";
import { Icon } from "../../components/common/icon";
import { Modal } from "../../components/common/modal";
import { SelectField } from "../../components/common/select_field";
import { SkeletonLines } from "../../components/common/skeleton";
import { EmptyState, ErrorState } from "../../components/common/state_blocks";
import { TableWrapper } from "../../components/common/table_wrapper";
import { TextField } from "../../components/common/text_field";
import { use_toast } from "../../components/common/toast_provider";
import { admin_service } from "../../services/admin_service";
import { use_async_data } from "../../shared/hooks/use_async_data";
import { use_debounced_value } from "../../shared/hooks/use_debounced_value";
import { error_message_from, field_errors_from, type FieldErrors } from "../../shared/utils/form_utils";
import { format_date_time, title_case } from "../../shared/utils/format_utils";
import { class_label, type SeatClass } from "../../types/seat_types";
import {
  FLIGHT_STATUSES,
  SEAT_EXTRA_TYPES,
  type ClassPricing,
  type FlightDetail,
  type FlightInput,
  type FlightListItem,
  type SeatExtraType,
} from "../../types/flight_types";

const FROZEN = ["departed", "arrived", "cancelled"];

/** "12.50" typed by an admin becomes 1250 cents. null when it is not a money amount. */
function to_cents(text: string): number | null {
  if (!/^\d+(\.\d{1,2})?$/.test(text.trim())) return null;
  return Math.round(Number(text) * 100);
}
const to_pesos = (cents: number) => (cents / 100).toFixed(2);

interface PricingDraft {
  base_price: string;
  cabin_baggage_kg: string;
  checked_baggage_kg: string;
  is_refundable: boolean;
  refund_percent: string;
  change_fee: string;
}

interface FormState {
  flight_number: string;
  airline: string;
  aircraft_id: string;
  origin_airport_id: string;
  destination_airport_id: string;
  departure_local: string;
  boarding_local: string;
  checkin_open_local: string;
  checkin_close_local: string;
  arrival_local: string;
  terminal: string;
  gate: string;
  meal_service: string;
  notes: string;
  pricing: Partial<Record<SeatClass, PricingDraft>>;
  extras: Partial<Record<SeatExtraType, string>>;
}

const EMPTY_PRICING: PricingDraft = { base_price: "", cabin_baggage_kg: "7", checked_baggage_kg: "20", is_refundable: false, refund_percent: "0", change_fee: "0.00" };

function initial_state(detail: FlightDetail | null): FormState {
  if (!detail) {
    return {
      flight_number: "", airline: "", aircraft_id: "", origin_airport_id: "", destination_airport_id: "",
      departure_local: "", boarding_local: "", checkin_open_local: "", checkin_close_local: "", arrival_local: "",
      terminal: "", gate: "", meal_service: "", notes: "", pricing: {}, extras: {},
    };
  }
  const pricing: FormState["pricing"] = {};
  for (const entry of detail.pricing) {
    pricing[entry.class] = {
      base_price: to_pesos(entry.base_price),
      cabin_baggage_kg: String(entry.cabin_baggage_kg),
      checked_baggage_kg: String(entry.checked_baggage_kg),
      is_refundable: entry.is_refundable,
      refund_percent: String(entry.refund_percent),
      change_fee: to_pesos(entry.change_fee),
    };
  }
  const extras: FormState["extras"] = {};
  for (const extra of detail.seat_extras) extras[extra.type] = to_pesos(extra.fee);
  return {
    flight_number: detail.flight_number, airline: detail.airline, aircraft_id: String(detail.aircraft_id),
    origin_airport_id: String(detail.origin_airport_id), destination_airport_id: String(detail.destination_airport_id),
    ...detail.local, terminal: detail.terminal, gate: detail.gate, meal_service: detail.meal_service, notes: detail.notes ?? "",
    pricing, extras,
  };
}

/** turns the form into the request body, or says which parts are not filled in properly. */
function to_input(form: FormState, classes: SeatClass[]): { input?: FlightInput; errors: FieldErrors } {
  const errors: FieldErrors = {};
  const required: (keyof FormState)[] = [
    "flight_number", "airline", "aircraft_id", "origin_airport_id", "destination_airport_id", "departure_local",
    "boarding_local", "checkin_open_local", "checkin_close_local", "arrival_local", "terminal", "gate", "meal_service",
  ];
  for (const key of required) if (String(form[key]).trim() === "") errors[key] = "Is Required";

  const pricing: ClassPricing[] = [];
  for (const seat_class of classes) {
    const draft = form.pricing[seat_class] ?? EMPTY_PRICING;
    const base_price = to_cents(draft.base_price);
    const change_fee = to_cents(draft.change_fee);
    const cabin = Number(draft.cabin_baggage_kg);
    const checked = Number(draft.checked_baggage_kg);
    const percent = Number(draft.refund_percent);
    if (base_price === null) errors[`price_${seat_class}`] = "Enter a Price Like 4500.00";
    if (change_fee === null) errors[`change_fee_${seat_class}`] = "Enter an Amount Like 500.00";
    if (!Number.isInteger(cabin) || cabin < 0) errors[`cabin_${seat_class}`] = "Whole Kg";
    if (!Number.isInteger(checked) || checked < 0) errors[`checked_${seat_class}`] = "Whole Kg";
    if (!Number.isInteger(percent) || percent < 0 || percent > 100) errors[`percent_${seat_class}`] = "0 to 100";
    if (base_price !== null && change_fee !== null) {
      pricing.push({ class: seat_class, base_price, cabin_baggage_kg: cabin, checked_baggage_kg: checked, is_refundable: draft.is_refundable, refund_percent: draft.is_refundable ? percent : 0, change_fee });
    }
  }

  const seat_extras: FlightInput["seat_extras"] = [];
  for (const type of SEAT_EXTRA_TYPES) {
    const text = form.extras[type];
    if (text === undefined || text.trim() === "") continue;
    const fee = to_cents(text);
    if (fee === null) errors[`extra_${type}`] = "Enter an Amount Like 250.00";
    else seat_extras.push({ type, fee });
  }

  if (Object.keys(errors).length > 0) return { errors };
  return {
    errors,
    input: {
      flight_number: form.flight_number, airline: form.airline, aircraft_id: Number(form.aircraft_id),
      origin_airport_id: Number(form.origin_airport_id), destination_airport_id: Number(form.destination_airport_id),
      departure_local: form.departure_local, boarding_local: form.boarding_local, checkin_open_local: form.checkin_open_local,
      checkin_close_local: form.checkin_close_local, arrival_local: form.arrival_local, terminal: form.terminal, gate: form.gate,
      meal_service: form.meal_service, notes: form.notes, pricing, seat_extras,
    },
  };
}

interface FlightFormProps {
  flight_id: number | null;
  onClose: () => void;
  onSaved: () => void;
}

function FlightFormModal({ flight_id, onClose, onSaved }: FlightFormProps) {
  const toast = use_toast();
  const lookups = use_async_data(async () => {
    const [airports, aircraft, detail] = await Promise.all([
      admin_service.airports.list(),
      admin_service.aircraft.list(),
      flight_id === null ? Promise.resolve(null) : admin_service.flights.get(flight_id),
    ]);
    return { airports, aircraft, detail };
  });
  return (
    <Modal open wide title={flight_id === null ? "Add Flight" : "Edit Flight"} onClose={onClose}>
      {!lookups.data && lookups.status === "loading" ? <SkeletonLines lines={6} label="Loading the Flight Form" /> : null}
      {!lookups.data && lookups.status === "error" ? <ErrorState message={lookups.error?.message ?? "Could Not Load the Form"} on_retry={lookups.reload} /> : null}
      {lookups.data ? (
        <FlightForm
          airports={lookups.data.airports}
          aircraft={lookups.data.aircraft}
          detail={lookups.data.detail}
          toast={toast}
          onClose={onClose}
          onSaved={onSaved}
        />
      ) : null}
    </Modal>
  );
}

type Lookups = NonNullable<ReturnType<typeof use_async_data<{
  airports: Awaited<ReturnType<typeof admin_service.airports.list>>;
  aircraft: Awaited<ReturnType<typeof admin_service.aircraft.list>>;
  detail: FlightDetail | null;
}>>["data"]>;

function FlightForm({ airports, aircraft, detail, toast, onClose, onSaved }: Lookups & { toast: ReturnType<typeof use_toast>; onClose: () => void; onSaved: () => void }) {
  const [form, set_form] = useState<FormState>(() => initial_state(detail));
  const [errors, set_errors] = useState<FieldErrors>({});
  const [problems, set_problems] = useState<string[]>([]);
  const [form_error, set_form_error] = useState<string | null>(null);
  const [saving, set_saving] = useState(false);

  const frozen = detail !== null && FROZEN.includes(detail.status);
  const seats_in_use = detail !== null && (detail.usage.held > 0 || detail.usage.booked > 0 || detail.usage.active_tickets > 0);
  const chosen = aircraft.find((item) => String(item.id) === form.aircraft_id);
  const classes = (chosen?.cabins ?? []).map((cabin) => cabin.class);

  const set = (key: keyof Omit<FormState, "pricing" | "extras">) => (event: ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
    set_form((current) => ({ ...current, [key]: event.target.value }));
  const set_price = (seat_class: SeatClass, patch: Partial<PricingDraft>) =>
    set_form((current) => ({ ...current, pricing: { ...current.pricing, [seat_class]: { ...(current.pricing[seat_class] ?? EMPTY_PRICING), ...patch } } }));

  const airport_options = [{ value: "", label: "Choose" }, ...airports.map((airport) => ({ value: String(airport.id), label: `${airport.code} ${airport.city}` }))];
  const aircraft_options = [{ value: "", label: "Choose" }, ...aircraft.map((item) => ({ value: String(item.id), label: `${item.registration} ${item.model}` }))];
  const origin = airports.find((airport) => String(airport.id) === form.origin_airport_id);
  const destination = airports.find((airport) => String(airport.id) === form.destination_airport_id);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (saving || frozen) return;
    const result = to_input(form, classes);
    set_errors(result.errors);
    set_problems([]);
    set_form_error(null);
    if (!result.input) return;

    set_saving(true);
    try {
      if (detail) await admin_service.flights.update(detail.id, result.input);
      else await admin_service.flights.create(result.input);
      toast.show(detail ? "Flight Saved" : "Flight Added", "success");
      onSaved();
    } catch (caught) {
      const from_server = field_errors_from(caught);
      set_errors(from_server);
      const known = new Set(Object.keys(form));
      set_problems(Object.entries(from_server).filter(([field]) => !known.has(field)).map(([field, message]) => `${field.replace(/[._]/g, " ")}: ${message}`));
      set_form_error(error_message_from(caught));
    } finally {
      set_saving(false);
    }
  };

  const text = (key: keyof Omit<FormState, "pricing" | "extras">, label: string, extra: Record<string, unknown> = {}) => (
    <TextField label={label} value={form[key]} onChange={set(key)} error={errors[key]} disabled={frozen} {...extra} />
  );

  return (
    <form onSubmit={submit} noValidate>
      {frozen ? <Banner kind="warning">A {title_case(detail?.status ?? "")} Flight Cannot Be Edited.</Banner> : null}
      {form_error ? <Banner kind="danger">{form_error}</Banner> : null}
      {problems.length > 0 ? <ul>{problems.map((problem) => <li key={problem}>{problem}</li>)}</ul> : null}

      <h3>Flight</h3>
      <div className="form_grid">
        {text("flight_number", "Flight Number", { hint: "For Example PR101" })}
        {text("airline", "Airline")}
        <SelectField label="Aircraft" options={aircraft_options} value={form.aircraft_id} onChange={set("aircraft_id")} error={errors.aircraft_id} disabled={frozen || seats_in_use} hint={seats_in_use ? "Locked, Seats Are Held or Booked" : undefined} />
        <SelectField label="Origin" options={airport_options} value={form.origin_airport_id} onChange={set("origin_airport_id")} error={errors.origin_airport_id} disabled={frozen} />
        <SelectField label="Destination" options={airport_options} value={form.destination_airport_id} onChange={set("destination_airport_id")} error={errors.destination_airport_id} disabled={frozen} />
        {text("terminal", "Terminal")}
        {text("gate", "Gate")}
        {text("meal_service", "Meal Service", { hint: "For Example Snack or Hot Meal" })}
      </div>

      <h3>Times</h3>
      <p>Departure, Boarding and Check In Use the {origin ? `${origin.code} (${origin.timezone})` : "origin"} Time Zone. Arrival Uses {destination ? `${destination.code} (${destination.timezone})` : "The Destination"} Time Zone.</p>
      <div className="form_grid">
        {text("departure_local", "Departure", { type: "datetime-local" })}
        {text("arrival_local", "Arrival", { type: "datetime-local" })}
        {text("boarding_local", "Boarding", { type: "datetime-local" })}
        {text("checkin_open_local", "Check In Opens", { type: "datetime-local" })}
        {text("checkin_close_local", "Check In Closes", { type: "datetime-local" })}
      </div>

      <h3>Prices and Fare Rules</h3>
      {classes.length === 0 ? <p>Choose an Aircraft to Price Its Classes.</p> : null}
      {classes.map((seat_class) => {
        const draft = form.pricing[seat_class] ?? EMPTY_PRICING;
        return (
          <fieldset className="repeat_row" key={seat_class} disabled={frozen}>
            <legend>{class_label(seat_class)}</legend>
            <div className="form_grid">
              <TextField label="Base Price (PHP)" inputMode="decimal" value={draft.base_price} onChange={(event: ChangeEvent<HTMLInputElement>) => set_price(seat_class, { base_price: event.target.value })} error={errors[`price_${seat_class}`]} />
              <TextField label="Cabin Baggage (Kg)" inputMode="numeric" value={draft.cabin_baggage_kg} onChange={(event: ChangeEvent<HTMLInputElement>) => set_price(seat_class, { cabin_baggage_kg: event.target.value })} error={errors[`cabin_${seat_class}`]} />
              <TextField label="Checked Baggage (Kg)" inputMode="numeric" value={draft.checked_baggage_kg} onChange={(event: ChangeEvent<HTMLInputElement>) => set_price(seat_class, { checked_baggage_kg: event.target.value })} error={errors[`checked_${seat_class}`]} />
              <TextField label="Change Fee (PHP)" inputMode="decimal" value={draft.change_fee} onChange={(event: ChangeEvent<HTMLInputElement>) => set_price(seat_class, { change_fee: event.target.value })} error={errors[`change_fee_${seat_class}`]} />
              <label className="check_row">
                <input type="checkbox" checked={draft.is_refundable} onChange={(event) => set_price(seat_class, { is_refundable: event.target.checked })} />
                Refundable ({class_label(seat_class)})
              </label>
              {draft.is_refundable ? (
                <TextField label="Refund Percent" inputMode="numeric" value={draft.refund_percent} onChange={(event: ChangeEvent<HTMLInputElement>) => set_price(seat_class, { refund_percent: event.target.value })} error={errors[`percent_${seat_class}`]} />
              ) : null}
            </div>
          </fieldset>
        );
      })}

      <h3>Seat Extras</h3>
      <p>Leave a Fee Empty When the Extra Is Not Offered.</p>
      <div className="form_grid">
        {SEAT_EXTRA_TYPES.map((type) => (
          <TextField key={type} label={`${title_case(type)} Fee (PHP)`} inputMode="decimal" disabled={frozen} value={form.extras[type] ?? ""} onChange={(event: ChangeEvent<HTMLInputElement>) => set_form((current) => ({ ...current, extras: { ...current.extras, [type]: event.target.value } }))} error={errors[`extra_${type}`]} />
        ))}
      </div>

      <h3>Notes</h3>
      {text("notes", "Notes (Optional)")}

      <div className="modal_footer">
        <Button variant="secondary" onClick={onClose}>Cancel</Button>
        <Button type="submit" loading={saving} disabled={frozen}>Save</Button>
      </div>
    </form>
  );
}

/** the next statuses a flight may move to. the backend enforces the same table. */
const NEXT_STATUS: Record<string, string[]> = {
  scheduled: ["delayed", "boarding", "cancelled"],
  delayed: ["scheduled", "delayed", "boarding", "cancelled"],
  boarding: ["departed", "cancelled"],
  departed: ["arrived"],
  arrived: [],
  cancelled: [],
};

function StatusModal({ flight, onClose, onSaved }: { flight: FlightListItem; onClose: () => void; onSaved: () => void }) {
  const toast = use_toast();
  const options = NEXT_STATUS[flight.status] ?? [];
  const [status, set_status] = useState(options[0] ?? "");
  const [minutes, set_minutes] = useState("");
  const [reason, set_reason] = useState("");
  const [errors, set_errors] = useState<FieldErrors>({});
  const [form_error, set_form_error] = useState<string | null>(null);
  const [saving, set_saving] = useState(false);

  const needs_reason = status === "delayed" || status === "cancelled";
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (saving) return;
    const found: FieldErrors = {};
    const delay = Number(minutes);
    if (status === "delayed" && (!Number.isInteger(delay) || delay < 1 || delay > 1440)) found.delay_minutes = "Enter Whole Minutes, 1 to 1440";
    if (needs_reason && reason.trim() === "") found.reason = "Is Required";
    set_errors(found);
    set_form_error(null);
    if (Object.keys(found).length > 0) return;
    set_saving(true);
    try {
      await admin_service.flights.change_status(flight.id, { status, delay_minutes: status === "delayed" ? delay : undefined, reason: needs_reason ? reason : undefined });
      toast.show(`${flight.flight_number} Is Now ${title_case(status)}`, "success");
      onSaved();
    } catch (caught) {
      set_errors(field_errors_from(caught));
      set_form_error(error_message_from(caught));
    } finally {
      set_saving(false);
    }
  };

  return (
    <Modal open title={`Change Status of ${flight.flight_number}`} onClose={onClose}>
      {options.length === 0 ? (
        <p>A {title_case(flight.status)} Flight Cannot Change Status Any More.</p>
      ) : (
        <form className="stack" onSubmit={submit} noValidate>
          {form_error ? <Banner kind="danger">{form_error}</Banner> : null}
          <p>Now: {title_case(flight.status)}</p>
          <SelectField label="New Status" value={status} onChange={(event) => set_status(event.target.value)} options={options.map((value) => ({ value, label: title_case(value) }))} />
          {status === "delayed" ? (
            <TextField label="Delay (Minutes)" inputMode="numeric" value={minutes} onChange={(event: ChangeEvent<HTMLInputElement>) => set_minutes(event.target.value)} error={errors.delay_minutes} />
          ) : null}
          {needs_reason ? <TextField label="Reason" value={reason} onChange={(event: ChangeEvent<HTMLInputElement>) => set_reason(event.target.value)} error={errors.reason} /> : null}
          {status === "cancelled" ? <Banner kind="warning">Cancelling Refunds Every Ticket on This Flight in Full and Tells the Passengers. This Cannot Be Undone.</Banner> : null}
          {status === "delayed" ? <Banner kind="info">Every Passenger With a Ticket Gets a Notification.</Banner> : null}
          <div className="modal_footer">
            <Button variant="secondary" onClick={onClose}>Cancel</Button>
            <Button type="submit" variant={status === "cancelled" ? "danger" : "primary"} loading={saving}>
              Change Status
            </Button>
          </div>
        </form>
      )}
    </Modal>
  );
}

function StatusBadge({ status, delay }: { status: string; delay: number }) {
  return <span className={`status_badge status_${status}`}>{status === "delayed" && delay > 0 ? `Delayed ${delay} Min` : title_case(status)}</span>;
}

export function FlightsPage() {
  const toast = use_toast();
  const confirm = use_confirm();
  const [search, set_search] = useState("");
  const [status, set_status] = useState("");
  const [page, set_page] = useState(1);
  const q = use_debounced_value(search, 300);
  const { status: load_status, data, error, reload } = use_async_data(
    () => admin_service.flights.list({ q, status, page }),
    [q, status, page],
  );
  // undefined: closed, null: adding, number: editing that flight
  const [editing, set_editing] = useState<number | null | undefined>(undefined);
  const [changing, set_changing] = useState<FlightListItem | null>(null);

  const remove = async (flight: FlightListItem) => {
    const sure = await confirm({
      title: `Delete ${flight.flight_number}?`,
      message: "The Flight Stops Showing up for Passengers. Flights With Active Tickets Cannot Be Deleted.",
      confirm_label: "Delete",
      danger: true,
    });
    if (!sure) return;
    try {
      await admin_service.flights.remove(flight.id);
      toast.show(`${flight.flight_number} Deleted`, "success");
      reload();
    } catch (caught) {
      toast.show(error_message_from(caught), "error");
    }
  };

  const rows = data?.data ?? [];
  const total_pages = data ? Math.max(1, Math.ceil(data.meta.total / data.meta.page_size)) : 1;

  return (
    <div className="stack">
      <div className="page_header">
        <h1>Flights</h1>
        <Button onClick={() => set_editing(null)}>
          <Icon name="plus" size={18} />
          Add Flight
        </Button>
      </div>

      <div className="form_grid">
        <TextField label="Search Flight Number or Airline" value={search} onChange={(event: ChangeEvent<HTMLInputElement>) => { set_search(event.target.value); set_page(1); }} />
        <SelectField
          label="Status"
          value={status}
          onChange={(event) => { set_status(event.target.value); set_page(1); }}
          options={[{ value: "", label: "All" }, ...FLIGHT_STATUSES.map((value) => ({ value, label: title_case(value) }))]}
        />
      </div>

      {!data && load_status === "loading" ? <SkeletonLines lines={5} label="Loading Flights" /> : null}
      {!data && load_status === "error" ? <ErrorState message={error?.message ?? "Could Not Load Flights"} on_retry={reload} /> : null}
      {data && rows.length === 0 ? <EmptyState title="No Flights Found" description="Add a Flight, or Change the Search." /> : null}
      {data && rows.length > 0 ? (
        <TableWrapper label="Flights">
          <table>
            <thead>
              <tr>
                <th>Flight</th>
                <th>Route</th>
                <th>Departs (UTC)</th>
                <th>Status</th>
                <th className="numeric">Seats Booked</th>
                <th>Aircraft</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((flight) => (
                <tr key={flight.id}>
                  <td><strong>{flight.flight_number}</strong></td>
                  <td>{flight.origin_code} to {flight.destination_code}</td>
                  <td>{format_date_time(flight.departure_at, "UTC")}</td>
                  <td><StatusBadge status={flight.status} delay={flight.delay_minutes} /></td>
                  <td className="numeric">{flight.booked_seats} / {flight.total_seats}</td>
                  <td>{flight.aircraft_registration}</td>
                  <td>
                    <div className="table_actions">
                      <Link className="btn btn_secondary" to={`/admin/flights/${flight.id}/tickets`} aria-label={`Tickets of ${flight.flight_number}`}>Tickets</Link>
                      <IconButton label={`Change Status of ${flight.flight_number}`} onClick={() => set_changing(flight)}><Icon name="refresh" size={18} /></IconButton>
                      <IconButton label={`Edit ${flight.flight_number}`} onClick={() => set_editing(flight.id)}><Icon name="edit" size={18} /></IconButton>
                      <IconButton label={`Delete ${flight.flight_number}`} className="icon_danger" onClick={() => remove(flight)}><Icon name="trash" size={18} /></IconButton>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </TableWrapper>
      ) : null}

      {data && data.meta.total > data.meta.page_size ? (
        <nav className="pager" aria-label="Pages">
          <Button variant="secondary" disabled={page <= 1} onClick={() => set_page(page - 1)}>Previous</Button>
          <span>Page {page} of {total_pages}</span>
          <Button variant="secondary" disabled={page >= total_pages} onClick={() => set_page(page + 1)}>Next</Button>
        </nav>
      ) : null}

      {changing ? <StatusModal flight={changing} onClose={() => set_changing(null)} onSaved={() => { set_changing(null); reload(); }} /> : null}
      {editing !== undefined ? (
        <FlightFormModal
          flight_id={editing}
          onClose={() => set_editing(undefined)}
          onSaved={() => { set_editing(undefined); reload(); }}
        />
      ) : null}
    </div>
  );
}

