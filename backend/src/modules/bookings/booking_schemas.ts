import { z } from "zod";
import { GENDERS, ID_TYPES, PASSENGER_TYPES, TRIP_TYPES } from "../../shared/constants/domain.js";
import { clean_optional_text, clean_text, email_field, phone_field } from "../../shared/utils/text_utils.js";
import { MAX_SEATS_PER_REQUEST } from "../seat_array/index.js";

const date_only = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "use the form 2000-01-31");

const leg_schema = z.object({
  flight_id: z.number().int().positive(),
  seats: z.array(z.string().trim().toUpperCase().min(2).max(5)).max(MAX_SEATS_PER_REQUEST),
});

const legs_schema = z.array(leg_schema).min(1).max(2);

/** a real calendar date, not 2000-02-31. */
export function is_real_date(value: string): boolean {
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export const passenger_schema = z.object({
  passenger_type: z.enum(PASSENGER_TYPES),
  title: clean_text(10),
  first_name: clean_text(60),
  middle_name: clean_optional_text(60),
  last_name: clean_text(60),
  date_of_birth: date_only,
  gender: z.enum(GENDERS),
  nationality: clean_text(60),
  id_type: z.enum(ID_TYPES),
  id_number: clean_text(30),
  id_expiry: date_only,
  issuing_country: clean_optional_text(60),
  email: email_field,
  phone: phone_field,
  address: clean_text(200),
  emergency_contact_name: clean_text(100),
  emergency_contact_phone: phone_field,
  meal_preference: clean_optional_text(60),
  special_assistance: clean_optional_text(200),
  frequent_flyer_number: clean_optional_text(30),
});
export type PassengerInput = z.infer<typeof passenger_schema>;

export const contact_schema = z.object({
  contact_name: clean_text(100),
  contact_email: email_field,
  contact_phone: phone_field,
  contact_address: clean_text(200),
});

const luhn_ok = (digits: string) => {
  let sum = 0;
  for (let index = 0; index < digits.length; index += 1) {
    let digit = Number(digits[digits.length - 1 - index]);
    if (index % 2 === 1) {
      digit *= 2;
      if (digit > 9) digit -= 9;
    }
    sum += digit;
  }
  return sum % 10 === 0;
};

/** a simulated payment. card details are checked for shape and never stored, only the last 4 digits. */
export const payment_schema = z.discriminatedUnion("method", [
  z.object({
    method: z.literal("card"),
    card_name: clean_text(80),
    card_number: z
      .string()
      .transform((value) => value.replace(/[\s-]/g, ""))
      .pipe(z.string().regex(/^\d{13,19}$/, "must be 13 to 19 digits").refine(luhn_ok, "is not a valid card number")),
    card_expiry: z.string().regex(/^(0[1-9]|1[0-2])\/\d{2}$/, "use the form MM/YY"),
    card_cvv: z.string().regex(/^\d{3,4}$/, "must be 3 or 4 digits"),
  }),
  z.object({ method: z.literal("e_wallet") }),
]);
export type PaymentInput = z.infer<typeof payment_schema>;

export const quote_schema = z.object({
  legs: legs_schema,
  passengers: z.array(z.object({ passenger_type: z.enum(PASSENGER_TYPES) })).min(1).max(9),
  promo_code: z.string().trim().toUpperCase().max(20).optional(),
});

export const create_booking_schema = z.object({
  trip_type: z.enum(TRIP_TYPES),
  legs: legs_schema,
  passengers: z.array(passenger_schema).min(1).max(9),
  contact: contact_schema,
  promo_code: z.string().trim().toUpperCase().max(20).optional(),
  payment: payment_schema,
});
export type CreateBookingInput = z.infer<typeof create_booking_schema>;

export const pay_schema = z.object({ payment: payment_schema });
