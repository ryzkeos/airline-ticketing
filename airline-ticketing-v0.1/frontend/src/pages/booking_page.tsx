import { useEffect, useMemo, useState, type ChangeEvent, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Banner } from "../components/common/banner";
import { Button } from "../components/common/button";
import { SkeletonLines } from "../components/common/skeleton";
import { EmptyState } from "../components/common/state_blocks";
import { TextField } from "../components/common/text_field";
import { use_toast } from "../components/common/toast_provider";
import { EMPTY_PAYMENT, PaymentFields, type PaymentForm } from "../components/booking/payment_fields";
import { PassengerFields, empty_passenger } from "../components/booking/passenger_fields";
import { PriceSummary } from "../components/booking/price_summary";
import { ApiError } from "../services/api_service";
import { booking_service } from "../services/booking_service";
import { error_message_from, field_errors_from, type FieldErrors } from "../shared/utils/form_utils";
import { format_date_time } from "../shared/utils/format_utils";
import { use_auth } from "../state/auth_context";
import { use_booking_draft } from "../state/booking_draft";
import type { ContactInput, PassengerInput, PassengerType, PaymentInput, Quote } from "../types/booking_types";

/** adults first, then children, then infants. the seats of a leg follow the same order. */
function passenger_types(adults: number, children: number, infants: number): PassengerType[] {
  return [...Array<PassengerType>(adults).fill("adult"), ...Array<PassengerType>(children).fill("child"), ...Array<PassengerType>(infants).fill("infant")];
}

function to_payment(form: PaymentForm): PaymentInput {
  return form.method === "e_wallet"
    ? { method: "e_wallet" }
    : { method: "card", card_name: form.card_name, card_number: form.card_number, card_expiry: form.card_expiry, card_cvv: form.card_cvv };
}

const REQUIRED: [keyof PassengerInput, string][] = [
  ["title", "Title"], ["first_name", "First Name"], ["last_name", "Last Name"], ["date_of_birth", "Date of Birth"], ["gender", "Gender"],
  ["nationality", "Nationality"], ["id_number", "ID Number"], ["id_expiry", "ID Expiry"], ["email", "Email"], ["phone", "Phone"],
  ["address", "Address"], ["emergency_contact_name", "Emergency Contact Name"], ["emergency_contact_phone", "Emergency Contact Phone"],
];

export function BookingPage() {
  const { draft, clear } = use_booking_draft();
  const { user } = use_auth();
  const navigate = useNavigate();
  const toast = use_toast();

  const types = useMemo(() => (draft ? passenger_types(draft.passengers.adults, draft.passengers.children, draft.passengers.infants) : []), [draft]);
  const [people, set_people] = useState<PassengerInput[]>(() =>
    types.map((type, index) =>
      index === 0 && user
        ? { ...empty_passenger(type), first_name: user.first_name, last_name: user.last_name, email: user.email, phone: user.phone ?? "", address: user.address ?? "" }
        : empty_passenger(type),
    ),
  );
  const [contact, set_contact] = useState<ContactInput>({
    contact_name: user ? `${user.first_name} ${user.last_name}` : "",
    contact_email: user?.email ?? "",
    contact_phone: user?.phone ?? "",
    contact_address: user?.address ?? "",
  });
  const [promo, set_promo] = useState("");
  const [applied_promo, set_applied_promo] = useState("");
  const [promo_error, set_promo_error] = useState<string | null>(null);
  const [payment, set_payment] = useState<PaymentForm>(EMPTY_PAYMENT);
  const [errors, set_errors] = useState<FieldErrors>({});
  const [form_error, set_form_error] = useState<string | null>(null);
  const [saving, set_saving] = useState(false);
  // set when a payment was declined, so the next try pays the same booking
  const [unpaid_booking, set_unpaid_booking] = useState<number | null>(null);

  const [quote, set_quote] = useState<Quote | null>(null);
  const [quote_error, set_quote_error] = useState<string | null>(null);

  const legs = draft?.legs.map((leg) => ({ flight_id: leg.flight.id, seats: leg.seats })) ?? [];
  const ready = draft !== null && legs.length > 0 && legs.every((leg) => leg.seats.length > 0);

  useEffect(() => {
    if (!ready) return;
    let cancelled = false;
    booking_service
      .quote({ legs, passengers: types.map((passenger_type) => ({ passenger_type })), promo_code: applied_promo || undefined })
      .then((result) => {
        if (cancelled) return;
        set_quote(result);
        set_quote_error(null);
        set_promo_error(null);
      })
      .catch((caught: unknown) => {
        if (cancelled) return;
        const promo_problem = caught instanceof ApiError ? caught.details.find((detail) => detail.field === "promo_code") : undefined;
        if (promo_problem) {
          set_promo_error(promo_problem.message);
          set_applied_promo("");
        } else set_quote_error(error_message_from(caught));
      });
    return () => {
      cancelled = true;
    };
    // the quote depends on the seats and the applied promo only
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, applied_promo, JSON.stringify(legs)]);

  if (!draft || !ready) {
    return (
      <EmptyState
        title="No Trip to Book"
        description="Search for a Flight and Pick Your Seats First."
        action={<Link to="/" className="btn btn_primary">Search Flights</Link>}
      />
    );
  }

  const change_person = (index: number, patch: Partial<PassengerInput>) => set_people((current) => current.map((person, at) => (at === index ? { ...person, ...patch } : person)));

  const check_locally = (): FieldErrors => {
    const found: FieldErrors = {};
    for (const [index, person] of people.entries()) {
      for (const [field, label] of REQUIRED) if (String(person[field] ?? "").trim() === "") found[`passengers.${index}.${field}`] = `${label} Is Required`;
      if (person.id_type === "passport" && (person.issuing_country ?? "").trim() === "") found[`passengers.${index}.issuing_country`] = "Issuing Country Is Required for a Passport";
    }
    for (const [field, label] of [["contact_name", "name"], ["contact_email", "email"], ["contact_phone", "phone"], ["contact_address", "address"]] as const) {
      if (contact[field].trim() === "") found[`contact.${field}`] = `${label} Is Required`;
    }
    if (payment.method === "card") {
      for (const [field, label] of [["card_name", "Name on Card"], ["card_number", "Card Number"], ["card_expiry", "expiry"], ["card_cvv", "cvv"]] as const) {
        if (payment[field].trim() === "") found[`payment.${field}`] = `${label} Is Required`;
      }
    }
    return found;
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (saving) return;
    const found = check_locally();
    set_errors(found);
    set_form_error(null);
    if (Object.keys(found).length > 0) {
      set_form_error("Please Fill In the Highlighted Fields.");
      return;
    }
    set_saving(true);
    try {
      const clean = (person: PassengerInput): PassengerInput => ({
        ...person,
        middle_name: person.middle_name || undefined,
        issuing_country: person.id_type === "passport" ? person.issuing_country : undefined,
        meal_preference: person.meal_preference || undefined,
        special_assistance: person.special_assistance || undefined,
        frequent_flyer_number: person.frequent_flyer_number || undefined,
      });
      const booking =
        unpaid_booking !== null
          ? await booking_service.pay(unpaid_booking, to_payment(payment))
          : await booking_service.create({
              trip_type: draft.trip_type,
              legs,
              passengers: people.map(clean),
              contact,
              promo_code: applied_promo || undefined,
              payment: to_payment(payment),
            });
      clear();
      toast.show(`Booking ${booking.pnr} Confirmed`, "success");
      navigate(`/bookings/${booking.id}`);
    } catch (caught) {
      set_errors(field_errors_from(caught));
      set_form_error(error_message_from(caught));
      if (caught instanceof ApiError && caught.code === "payment_failed") {
        const raw = caught.raw_details as { booking_id?: number } | undefined;
        if (typeof raw?.booking_id === "number") set_unpaid_booking(raw.booking_id);
      }
    } finally {
      set_saving(false);
    }
  };

  return (
    <form className="stack" onSubmit={submit} noValidate aria-label="Booking">
      <h1>Passenger Details and Payment</h1>
      <section className="card stack" aria-label="Your Trip">
        <div className="section_head">
          <h2>Your Trip</h2>
          <span className="section_note">{people.length} Passenger{people.length === 1 ? "" : "s"}</span>
        </div>
        <ul className="plain_list trip_rows">
          {draft.legs.map((leg) => (
            <li key={leg.flight.id} className="trip_row">
              <strong>{leg.flight.flight_number}</strong>
              <span>
                {leg.flight.origin.code} to {leg.flight.destination.code}
              </span>
              <span>{format_date_time(leg.flight.departure_at, leg.flight.origin.timezone)}</span>
              <span>Seats {leg.seats.join(", ")}</span>
            </li>
          ))}
        </ul>
        <p>Your Seats Are Held for a Short Time. Finish This Page Before They Expire.</p>
      </section>

      {form_error ? <Banner kind="danger">{form_error}</Banner> : null}
      {unpaid_booking !== null ? <Banner kind="info">Your Booking Is Saved but Not Paid. Check the Payment Details and Try Again.</Banner> : null}

      {people.map((person, index) => (
        <PassengerFields key={index} index={index} person={person} errors={errors} on_change={(patch) => change_person(index, patch)} />
      ))}

      <section className="card stack" aria-label="Contact Details">
        <h2>Contact Details</h2>
        <div className="form_grid">
          <TextField label="Contact Name" value={contact.contact_name} onChange={(event: ChangeEvent<HTMLInputElement>) => set_contact({ ...contact, contact_name: event.target.value })} error={errors["contact.contact_name"]} />
          <TextField label="Contact Email" type="email" value={contact.contact_email} onChange={(event: ChangeEvent<HTMLInputElement>) => set_contact({ ...contact, contact_email: event.target.value })} error={errors["contact.contact_email"]} />
          <TextField label="Contact Phone" type="tel" value={contact.contact_phone} onChange={(event: ChangeEvent<HTMLInputElement>) => set_contact({ ...contact, contact_phone: event.target.value })} error={errors["contact.contact_phone"]} />
          <TextField label="Contact Address" value={contact.contact_address} onChange={(event: ChangeEvent<HTMLInputElement>) => set_contact({ ...contact, contact_address: event.target.value })} error={errors["contact.contact_address"]} />
        </div>
      </section>

      <section className="card stack" aria-label="Price">
        <h2>Price</h2>
        <div className="promo_row">
          <TextField label="Promo Code (Optional)" value={promo} onChange={(event: ChangeEvent<HTMLInputElement>) => set_promo(event.target.value)} error={promo_error ?? undefined} disabled={unpaid_booking !== null} />
          <Button variant="secondary" onClick={() => set_applied_promo(promo.trim().toUpperCase())} disabled={unpaid_booking !== null || promo.trim() === ""}>
            Apply Code
          </Button>
        </div>
        {quote_error ? <Banner kind="danger">{quote_error}</Banner> : null}
        {!quote && !quote_error ? <SkeletonLines lines={4} label="Working Out the Price" /> : null}
        {quote ? <PriceSummary quote={quote} /> : null}
      </section>

      <section className="card stack" aria-label="Payment">
        <h2>Payment</h2>
        <PaymentFields value={payment} errors={errors} on_change={(patch) => set_payment({ ...payment, ...patch })} />
      </section>

      <div className="row_actions row_actions_end row_actions_split">
        <Link to="/" className="btn btn_secondary">
          Back to Search
        </Link>
        <Button type="submit" loading={saving} disabled={!quote}>
          Pay Now
        </Button>
      </div>
    </form>
  );
}
