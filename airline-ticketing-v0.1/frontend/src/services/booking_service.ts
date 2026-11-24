import type { AppNotification, BookingDetail, BookingListItem, CancelResult, CreateBookingInput, PaymentInput, Quote, RefundPreview } from "../types/booking_types";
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
  cancel_preview: (id: number, ticket_ids: number[]) => api.post<RefundPreview>(`/bookings/${id}/cancel_preview`, { ticket_ids }),
  cancel: (id: number, ticket_ids: number[]) => api.post<CancelResult>(`/bookings/${id}/cancel`, { ticket_ids }),
  check_in: (id: number, flight_id: number) => api.post<BookingDetail>(`/bookings/${id}/check_in`, { flight_id }),
  notifications: () => api.get<AppNotification[]>("/notifications"),
  read_all_notifications: () => api.post<{ updated: number }>("/notifications/read_all", {}),
};
