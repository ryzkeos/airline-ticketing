export type UserRole = "admin" | "user";

export interface User {
  id: number;
  first_name: string;
  last_name: string;
  email: string;
  phone: string;
  address: string;
  role: UserRole;
  created_at: string;
}

export interface Airport {
  id: number;
  code: string;
  name: string;
  city: string;
  country: string;
  timezone: string;
}

export interface AdminAirport extends Airport {
  flight_count: number;
}

export type AirportInput = Omit<Airport, "id">;

export interface FieldError {
  field: string;
  message: string;
}
