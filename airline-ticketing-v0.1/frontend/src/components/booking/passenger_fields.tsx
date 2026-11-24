import type { ChangeEvent } from "react";
import { SelectField } from "../common/select_field";
import { TextField } from "../common/text_field";
import type { FieldErrors } from "../../shared/utils/form_utils";
import type { PassengerInput, PassengerType } from "../../types/booking_types";

export const TITLE_OPTIONS = ["mr", "ms", "mrs", "mx", "master", "miss"].map((value) => ({ value, label: value }));
const GENDER_OPTIONS = ["male", "female", "other"].map((value) => ({ value, label: value }));
const ID_OPTIONS = [{ value: "passport", label: "passport" }, { value: "national_id", label: "national id" }];
const MEAL_OPTIONS = ["", "vegetarian", "vegan", "halal", "kosher", "gluten free", "child meal"].map((value) => ({ value, label: value === "" ? "no preference" : value }));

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

const TYPE_TEXT: Record<PassengerType, string> = { adult: "adult (12 and older)", child: "child (2 to 11)", infant: "infant (under 2, no seat)" };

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
  const who = `passenger ${index + 1}`;

  return (
    <fieldset className="card passenger_card">
      <legend>
        {who}: {TYPE_TEXT[person.passenger_type]}
      </legend>
      <div className="form_grid">
        {choose("title", `${who} title`, [{ value: "", label: "choose" }, ...TITLE_OPTIONS])}
        {text("first_name", `${who} first name`)}
        {text("middle_name", `${who} middle name (optional)`)}
        {text("last_name", `${who} last name`)}
        {text("date_of_birth", `${who} date of birth`, { type: "date" })}
        {choose("gender", `${who} gender`, [{ value: "", label: "choose" }, ...GENDER_OPTIONS])}
        {text("nationality", `${who} nationality`)}
        {choose("id_type", `${who} id type`, ID_OPTIONS)}
        {text("id_number", `${who} id number`)}
        {text("id_expiry", `${who} id expiry`, { type: "date" })}
        {person.id_type === "passport" ? text("issuing_country", `${who} issuing country`) : null}
        {text("email", `${who} email`, { type: "email" })}
        {text("phone", `${who} phone`, { type: "tel" })}
        {text("address", `${who} address`)}
        {text("emergency_contact_name", `${who} emergency contact name`)}
        {text("emergency_contact_phone", `${who} emergency contact phone`, { type: "tel" })}
        {choose("meal_preference", `${who} meal preference (optional)`, MEAL_OPTIONS)}
        {text("special_assistance", `${who} special assistance (optional)`)}
        {text("frequent_flyer_number", `${who} frequent flyer number (optional)`)}
      </div>
    </fieldset>
  );
}
