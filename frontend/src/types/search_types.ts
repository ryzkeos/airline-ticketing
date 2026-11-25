import type { Airport } from "./api_types";
import type { FlightDetail, FlightStatus } from "./flight_types";
import type { SeatClass, SeatMapData } from "./seat_types";

export interface SearchAirport {
  id: number;
  code: string;
  city: string;
  timezone: string;
}

export interface SearchOffer {
  class: SeatClass;
  /** cents */
  base_price: number;
  available: number;
  is_refundable: boolean;
}

export interface SearchFlight {
  id: number;
  flight_number: string;
  airline: string;
  departure_at: string;
  arrival_at: string;
  duration_min: number;
  status: FlightStatus;
  /** cents, the cheapest matching class */
  from_price: number;
  origin: SearchAirport;
  destination: SearchAirport;
  offers: SearchOffer[];
  seats_left: Record<SeatClass, number>;
}

export interface SearchParams {
  q: string;
  origin: string;
  destination: string;
  date: string;
  seat_class: string;
  passengers: number;
  max_price: string;
  sort: string;
  flex: number;
}

/** a flight as passengers see it: no usage counts and no staff fields. */
export type PublicFlight = Omit<FlightDetail, "usage" | "local" | "created_by" | "deleted_at"> & { origin: Airport; destination: Airport };

export interface SeatsView {
  seat_map: SeatMapData;
  /** seat label to extra fee in cents */
  seat_fees: Record<string, number>;
  base_prices: Partial<Record<SeatClass, number>>;
  my_holds: { label: string; hold_expires_at: string }[];
  hold_minutes: number;
}

export interface HeldSeat {
  label: string;
  class: SeatClass;
  fee: number;
  hold_expires_at: string;
}

export interface PassengerCounts {
  adults: number;
  children: number;
  infants: number;
}
