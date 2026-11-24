import type { SeatClass, SeatCounts, SeatMapData } from "./seat_types";

export interface Dashboard {
  revenue: { paid: number; refunded: number; net: number };
  tickets_sold: number;
  customers: number;
  upcoming_flights: number;
  bookings_by_status: Record<string, number>;
  flights_by_status: Record<string, number>;
  occupancy: { id: number; flight_number: string; departure_at: string; status: string; origin_code: string; destination_code: string; total_seats: number; booked_seats: number; held_seats: number }[];
  top_routes: { origin_code: string; destination_code: string; tickets: number }[];
  recent_bookings: { id: number; pnr: string; contact_name: string; total: number; status: string; created_at: string }[];
}

export interface ManifestTicket {
  id: number;
  ticket_number: string;
  seat_label: string | null;
  class: SeatClass;
  status: string;
  baggage_kg: number;
  boarding_group: string | null;
  passenger_type: string;
  first_name: string;
  last_name: string;
  meal_preference: string | null;
  special_assistance: string | null;
  booking_id: number;
  pnr: string;
  contact_email: string;
}

export interface Manifest {
  flight: { id: number; flight_number: string; airline: string; status: string; departure_at: string; arrival_at: string; origin_code: string; destination_code: string };
  tickets: ManifestTicket[];
  seat_map: SeatMapData;
  passenger_names: Record<string, string>;
  seats_by_class: Record<string, SeatCounts>;
}

export interface TicketHit {
  id: number;
  ticket_number: string;
  status: string;
  seat_label: string | null;
  class: SeatClass;
  flight_number: string;
  departure_at: string;
  booking_id: number;
  pnr: string;
  passenger_name: string;
}

export interface CustomerRow {
  id: number;
  first_name: string;
  last_name: string;
  email: string;
  phone: string;
  created_at: string;
  booking_count: number;
  net_spent: number;
}

export interface CustomerDetail {
  id: number;
  first_name: string;
  last_name: string;
  email: string;
  phone: string;
  address: string;
  created_at: string;
  bookings: { id: number; pnr: string; trip_type: string; total: number; status: string; created_at: string }[];
}
