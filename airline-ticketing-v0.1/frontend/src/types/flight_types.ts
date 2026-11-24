import type { Airport } from "./api_types";
import type { SeatClass, SeatCounts } from "./seat_types";

export const FLIGHT_STATUSES = ["scheduled", "delayed", "boarding", "departed", "arrived", "cancelled"] as const;
export type FlightStatus = (typeof FLIGHT_STATUSES)[number];

export const SEAT_EXTRA_TYPES = ["exit_row", "extra_legroom", "window", "aisle"] as const;
export type SeatExtraType = (typeof SEAT_EXTRA_TYPES)[number];

export interface FlightListItem {
  id: number;
  flight_number: string;
  airline: string;
  departure_at: string;
  arrival_at: string;
  status: FlightStatus;
  delay_minutes: number;
  origin_code: string;
  destination_code: string;
  aircraft_registration: string;
  total_seats: number;
  booked_seats: number;
}

export interface ClassPricing {
  class: SeatClass;
  /** cents */
  base_price: number;
  cabin_baggage_kg: number;
  checked_baggage_kg: number;
  is_refundable: boolean;
  refund_percent: number;
  /** cents */
  change_fee: number;
}

export interface SeatExtra {
  type: SeatExtraType;
  /** cents */
  fee: number;
}

export interface FlightDetail {
  id: number;
  flight_number: string;
  airline: string;
  aircraft_id: number;
  origin_airport_id: number;
  destination_airport_id: number;
  departure_at: string;
  arrival_at: string;
  duration_min: number;
  terminal: string;
  gate: string;
  boarding_at: string;
  checkin_open_at: string;
  checkin_close_at: string;
  status: FlightStatus;
  delay_minutes: number;
  delay_reason: string | null;
  meal_service: string;
  notes: string | null;
  origin: Airport;
  destination: Airport;
  aircraft: { id: number; model: string; registration: string; total_seats: number };
  pricing: ClassPricing[];
  seat_extras: SeatExtra[];
  seats_by_class: Record<SeatClass, SeatCounts>;
  usage: { held: number; booked: number; blocked: number; total: number; active_tickets: number };
  /** the times as typed by the admin, in each airport's own time zone */
  local: {
    departure_local: string;
    boarding_local: string;
    checkin_open_local: string;
    checkin_close_local: string;
    arrival_local: string;
  };
}

export interface FlightInput {
  flight_number: string;
  airline: string;
  aircraft_id: number;
  origin_airport_id: number;
  destination_airport_id: number;
  departure_local: string;
  boarding_local: string;
  checkin_open_local: string;
  checkin_close_local: string;
  arrival_local: string;
  terminal: string;
  gate: string;
  meal_service: string;
  notes?: string;
  pricing: ClassPricing[];
  seat_extras: SeatExtra[];
}

export interface FlightFilters {
  q: string;
  status: string;
  page: number;
}

export type AmountType = "percent" | "fixed";

export interface TaxFee {
  id: number;
  name: string;
  category: "tax" | "fee";
  type: AmountType;
  /** whole percent, or cents when the type is fixed */
  value: number;
  applies_to: "fare" | "total" | "per_passenger";
}
export type TaxFeeInput = Omit<TaxFee, "id">;

export interface PromoCode {
  id: number;
  code: string;
  discount_type: AmountType;
  value: number;
  valid_from: string;
  valid_to: string;
  max_uses: number;
  used_count: number;
}
export type PromoInput = Omit<PromoCode, "id" | "used_count">;
