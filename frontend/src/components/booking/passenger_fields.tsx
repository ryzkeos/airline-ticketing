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

const TYPE_TEXT: Record<PassengerType, string> = { adult: "Adult (12 and Older)", child: "Child (2 to 11)", infant: "Infant (Under 2, No Seat)" };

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
    <fieldset className="card passenger_card">
      <legend>
        {who}: {TYPE_TEXT[person.passenger_type]}
      </legend>
      <div className="form_grid">
        {choose("title", `${who} Title`, [{ value: "", label: "Choose" }, ...TITLE_OPTIONS])}
        {text("first_name", `${who} First Name`)}
        {text("middle_name", `${who} Middle Name (Optional)`)}
        {text("last_name", `${who} Last Name`)}
        {text("date_of_birth", `${who} Date of Birth`, { type: "date" })}
        {choose("gender", `${who} Gender`, [{ value: "", label: "Choose" }, ...GENDER_OPTIONS])}
        {text("nationality", `${who} Nationality`)}
        {choose("id_type", `${who} ID Type`, ID_OPTIONS)}
        {text("id_number", `${who} ID Number`)}
        {text("id_expiry", `${who} ID Expiry`, { type: "date" })}
        {person.id_type === "passport" ? text("issuing_country", `${who} Issuing Country`) : null}
        {text("email", `${who} Email`, { type: "email" })}
        {text("phone", `${who} Phone`, { type: "tel" })}
        {text("address", `${who} Address`)}
        {text("emergency_contact_name", `${who} Emergency Contact Name`)}
        {text("emergency_contact_phone", `${who} Emergency Contact Phone`, { type: "tel" })}
        {choose("meal_preference", `${who} Meal Preference (Optional)`, MEAL_OPTIONS)}
        {text("special_assistance", `${who} Special Assistance (Optional)`)}
        {text("frequent_flyer_number", `${who} Frequent Flyer Number (Optional)`)}
      </div>
    </fieldset>
  );
}
