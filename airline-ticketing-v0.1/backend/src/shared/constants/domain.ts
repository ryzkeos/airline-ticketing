// single source for every enum used by the schema, the seat_array module and validators.

export const USER_ROLES = ["admin", "user"] as const;
export type UserRole = (typeof USER_ROLES)[number];

export const SEAT_CLASSES = ["first", "business", "premium_economy", "economy"] as const;
export type SeatClass = (typeof SEAT_CLASSES)[number];

export const SEAT_STATES = ["available", "held", "booked", "blocked"] as const;
export type SeatStateName = (typeof SEAT_STATES)[number];

export const FLIGHT_STATUSES = [
  "scheduled",
  "delayed",
  "boarding",
  "departed",
  "arrived",
  "cancelled",
] as const;
export type FlightStatus = (typeof FLIGHT_STATUSES)[number];

export const SEAT_EXTRA_TYPES = ["exit_row", "extra_legroom", "window", "aisle"] as const;
export type SeatExtraType = (typeof SEAT_EXTRA_TYPES)[number];

export const TRIP_TYPES = ["one_way", "round_trip"] as const;
export type TripType = (typeof TRIP_TYPES)[number];

export const BOOKING_STATUSES = ["held", "confirmed", "cancelled", "refunded"] as const;
export type BookingStatus = (typeof BOOKING_STATUSES)[number];

export const PASSENGER_TYPES = ["adult", "child", "infant"] as const;
export type PassengerType = (typeof PASSENGER_TYPES)[number];

export const ID_TYPES = ["passport", "national_id"] as const;
export type IdType = (typeof ID_TYPES)[number];

export const GENDERS = ["male", "female", "other"] as const;
export type Gender = (typeof GENDERS)[number];

export const TICKET_STATUSES = [
  "booked",
  "checked_in",
  "boarded",
  "no_show",
  "cancelled",
  "refunded",
] as const;
export type TicketStatus = (typeof TICKET_STATUSES)[number];

/** ticket statuses that still occupy a seat. */
export const ACTIVE_TICKET_STATUSES = ["booked", "checked_in", "boarded", "no_show"] as const;

export const PAYMENT_STATUSES = ["pending", "paid", "failed", "refunded"] as const;
export type PaymentStatus = (typeof PAYMENT_STATUSES)[number];

export const AMOUNT_TYPES = ["percent", "fixed"] as const;
export type AmountType = (typeof AMOUNT_TYPES)[number];

export const TAX_FEE_CATEGORIES = ["tax", "fee"] as const;
export type TaxFeeCategory = (typeof TAX_FEE_CATEGORIES)[number];

export const TAX_FEE_APPLIES_TO = ["fare", "total", "per_passenger"] as const;
export type TaxFeeAppliesTo = (typeof TAX_FEE_APPLIES_TO)[number];
