import type { SeatClass } from "./seat_types";

export type PassengerType = "adult" | "child" | "infant";

export interface QuoteLine {
  passenger_type: PassengerType;
  flight_id: number;
  class: SeatClass;
  base_price: number;
  seat_fee: number;
  fare: number;
}

export interface Quote {
  lines: QuoteLine[];
  fares: number;
  seat_fees: number;
  subtotal: number;
  charges: { name: string; category: "tax" | "fee"; amount: number }[];
  taxes: number;
  fees: number;
  discount: number;
  total: number;
  promo_code: string | null;
}

export interface PassengerInput {
  passenger_type: PassengerType;
  title: string;
  first_name: string;
  middle_name?: string;
  last_name: string;
  date_of_birth: string;
  gender: string;
  nationality: string;
  id_type: string;
  id_number: string;
  id_expiry: string;
  issuing_country?: string;
  email: string;
  phone: string;
  address: string;
  emergency_contact_name: string;
  emergency_contact_phone: string;
  meal_preference?: string;
  special_assistance?: string;
  frequent_flyer_number?: string;
}

export interface ContactInput {
  contact_name: string;
  contact_email: string;
  contact_phone: string;
  contact_address: string;
}

export type PaymentInput =
  | { method: "card"; card_name: string; card_number: string; card_expiry: string; card_cvv: string }
  | { method: "e_wallet" };

export interface CreateBookingInput {
  trip_type: "one_way" | "round_trip";
  legs: { flight_id: number; seats: string[] }[];
  passengers: PassengerInput[];
  contact: ContactInput;
  promo_code?: string;
  payment: PaymentInput;
}

export interface BookingPassenger extends PassengerInput {
  id: number;
  linked_adult_id: number | null;
}

export interface BookingTicket {
  id: number;
  ticket_number: string;
  passenger_id: number;
  flight_id: number;
  seat_label: string | null;
  class: SeatClass;
  fare: number;
  seat_fee: number;
  baggage_kg: number;
  boarding_group: string;
  status: string;
  qr_code_data: string;
  issued_at: string;
  checked_in_at: string | null;
  flight_number: string;
  airline: string;
  departure_at: string;
  arrival_at: string;
  boarding_at: string;
  checkin_open_at: string;
  checkin_close_at: string;
  terminal: string;
  gate: string;
  flight_status: string;
  delay_minutes: number;
  origin_code: string;
  origin_city: string;
  origin_timezone: string;
  destination_code: string;
  destination_city: string;
  destination_timezone: string;
}

export interface BookingPayment {
  id: number;
  method: string;
  amount: number;
  status: string;
  reference: string;
  created_at: string;
}

export interface BookingDetail {
  id: number;
  pnr: string;
  trip_type: "one_way" | "round_trip";
  contact_name: string;
  contact_email: string;
  contact_phone: string;
  contact_address: string;
  subtotal: number;
  taxes: number;
  fees: number;
  discount: number;
  promo_code: string | null;
  total: number;
  status: string;
  created_at: string;
  passengers: BookingPassenger[];
  tickets: BookingTicket[];
  payments: BookingPayment[];
  legs: { leg_index: number; flight_id: number; seats: string[] }[];
}

export interface BookingListItem {
  id: number;
  pnr: string;
  trip_type: "one_way" | "round_trip";
  total: number;
  status: string;
  created_at: string;
  passenger_count: number;
  /** some ticket is refundable and its flight has not left */
  can_cancel: boolean;
  legs: { flight_number: string; origin: string; destination: string; departure_at: string }[];
}

export interface RefundLine {
  ticket_id: number;
  ticket_number: string;
  passenger_name: string;
  flight_number: string;
  /** cents */
  refund: number;
  rule: "refundable" | "not_refundable" | "full";
  fare_refund: number;
  taxes_refund: number;
  fee_charged: number;
}

export interface RefundPreview {
  lines: RefundLine[];
  total: number;
}

export interface CancelResult extends RefundPreview {
  booking_status: string;
  booking: BookingDetail;
}

export interface AppNotification {
  id: number;
  type: string;
  body: string;
  read: boolean;
  created_at: string;
}
