import type { BookingDetail, BookingListItem, CreateBookingInput, PaymentInput, Quote } from "../types/booking_types";
import { api } from "./api_service";

export interface QuoteRequest {
  legs: { flight_id: number; seats: string[] }[];
  passengers: { passenger_type: string }[];
  promo_code?: string;
}

export const booking_service = {
  quote: (request: QuoteRequest) => api.post<Quote>("/bookings/quote", request),
  create: (input: CreateBookingInput) => api.post<BookingDetail>("/bookings", input),
  pay: (id: number, payment: PaymentInput) => api.post<BookingDetail>(`/bookings/${id}/pay`, { payment }),
  list: () => api.get<BookingListItem[]>("/bookings"),
  get: (id: number) => api.get<BookingDetail>(`/bookings/${id}`),
};
