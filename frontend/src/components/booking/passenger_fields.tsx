import type { ChangeEvent } from "react";
import { SelectField } from "../common/select_field";
import { TextField } from "../common/text_field";
import type { FieldErrors } from "../../shared/utils/form_utils";
import type { PassengerInput, PassengerType } from "../../types/booking_types";
import { title_case } from "../../shared/utils/format_utils";

export const TITLE_OPTIONS = ["mr", "ms", "mrs", "mx", "master", "miss"].map((value) => ({ value, label: title_case(value) }));
const GENDER_OPTIONS = ["male", "female", "other"].map((value) => ({ value, label: title_case(value) }));
const ID_OPTIONS = [{ value: "passport", label: "Passport" }, { value: "national_id", label: "National ID" }];
const MEAL_OPTIONS = ["", "vegetarian", "vegan", "halal", "kosher", "Gluten Free", "Child Meal"].map((value) => ({ value, label: value === "" ? "No Preference" : title_case(value) }));

export function empty_passenger(passenger_type: PassengerType): PassengerInput {
  return {
    passenger_type, title: "", first_name: "", middle_name: "", last_name: "", date_of_birth: "", gender: "", nationality: "",
    id_type: "passport", id_number: "", id_expiry: "", issuing_country: "", email: "", phone: "", address: "",
    emergency_contact_name: "", emergency_contact_phone: "", meal_preference: "", special_assistance: "", frequent_flyer_number: "",
  };
}

interface Props {
  index: number;
  person: PassengerInput;
  errors: FieldErrors;
  on_change: (patch: Partial<PassengerInput>) => void;
}

const TYPE_TEXT: Record<PassengerType, string> = { adult: "Adult", child: "Child", infant: "Infant" };

/** every mandatory passenger field. errors come from the server as "passengers.0.field". */
export function PassengerFields({ index, person, errors, on_change }: Props) {
  const key = (field: string) => errors[`passengers.${index}.${field}`];
  const text = (field: keyof PassengerInput, label: string, extra: Record<string, unknown> = {}) => (
    <TextField
      label={label}
      value={(person[field] as string | undefined) ?? ""}
      onChange={(event: ChangeEvent<HTMLInputElement>) => on_change({ [field]: event.target.value })}
      error={key(field)}
      {...extra}
    />
  );
  const choose = (field: keyof PassengerInput, label: string, options: { value: string; label: string }[]) => (
    <SelectField label={label} value={(person[field] as string | undefined) ?? ""} onChange={(event) => on_change({ [field]: event.target.value })} options={options} error={key(field)} />
  );
  const who = `Passenger ${index + 1}`;

  return (
    <section className="card passenger_card" aria-label={who}>
      <div className="section_head">
        <h2>{who}</h2>
        <span className="section_note">{TYPE_TEXT[person.passenger_type]}</span>
      </div>
      <div className="form_grid">
        {choose("title", "Title", [{ value: "", label: "Choose" }, ...TITLE_OPTIONS])}
        {text("first_name", "First Name")}
        {text("middle_name", "Middle Name (Optional)")}
        {text("last_name", "Last Name")}
        {text("date_of_birth", "Date of Birth", { type: "date" })}
        {choose("gender", "Gender", [{ value: "", label: "Choose" }, ...GENDER_OPTIONS])}
        {text("nationality", "Nationality")}
        {choose("id_type", "ID Type", ID_OPTIONS)}
        {text("id_number", "ID Number")}
        {text("id_expiry", "ID Expiry", { type: "date" })}
        {person.id_type === "passport" ? text("issuing_country", "Issuing Country") : null}
        {text("email", "Email", { type: "email" })}
        {text("phone", "Phone", { type: "tel" })}
        {text("address", "Address")}
        {text("emergency_contact_name", "Emergency Contact Name")}
        {text("emergency_contact_phone", "Emergency Contact Phone", { type: "tel" })}
        {choose("meal_preference", "Meal Preference (Optional)", MEAL_OPTIONS)}
        {text("special_assistance", "Special Assistance (Optional)")}
        {text("frequent_flyer_number", "Frequent Flyer Number (Optional)")}
      </div>
    </section>
  );
}
