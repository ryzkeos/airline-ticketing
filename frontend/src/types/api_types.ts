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

export interface FieldError {
  field: string;
  message: string;
}
