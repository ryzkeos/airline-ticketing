import type { AdminAirport, AirportInput } from "../types/api_types";
import type { AdminAircraft, AircraftDetail, AircraftInput, Cabin, LayoutPreview } from "../types/seat_types";
import type { FlightDetail, FlightFilters, FlightInput, FlightListItem, PromoCode, PromoInput, TaxFee, TaxFeeInput } from "../types/flight_types";
import { api, api_page, api_request } from "./api_service";

export const admin_service = {
  aircraft: {
    list: () => api.get<AdminAircraft[]>("/admin/aircraft"),
    get: (id: number) => api.get<AircraftDetail>(`/admin/aircraft/${id}`),
    preview: (cabins: Cabin[]) => api.post<LayoutPreview>("/admin/aircraft/preview", { cabins }),
    create: (input: AircraftInput) => api.post<AdminAircraft>("/admin/aircraft", input),
    update: (id: number, input: AircraftInput) => api_request<AdminAircraft>("PUT", `/admin/aircraft/${id}`, input),
    remove: (id: number) => api_request<{ deleted: boolean }>("DELETE", `/admin/aircraft/${id}`),
  },
  flights: {
    list: (filters: FlightFilters) => {
      const query = new URLSearchParams({ page: String(filters.page), page_size: "15" });
      if (filters.q.trim()) query.set("q", filters.q.trim());
      if (filters.status) query.set("status", filters.status);
      return api_page<FlightListItem>(`/admin/flights?${query.toString()}`);
    },
    get: (id: number) => api.get<FlightDetail>(`/admin/flights/${id}`),
    create: (input: FlightInput) => api.post<FlightDetail>("/admin/flights", input),
    update: (id: number, input: FlightInput) => api_request<FlightDetail>("PUT", `/admin/flights/${id}`, input),
    remove: (id: number) => api_request<{ deleted: boolean }>("DELETE", `/admin/flights/${id}`),
    change_status: (id: number, change: { status: string; delay_minutes?: number; reason?: string }) =>
      api_request<FlightDetail>("PUT", `/admin/flights/${id}/status`, change),
  },
  tax_fees: {
    list: () => api.get<TaxFee[]>("/admin/tax_fees"),
    create: (input: TaxFeeInput) => api.post<TaxFee>("/admin/tax_fees", input),
    update: (id: number, input: TaxFeeInput) => api_request<TaxFee>("PUT", `/admin/tax_fees/${id}`, input),
    remove: (id: number) => api_request<{ deleted: boolean }>("DELETE", `/admin/tax_fees/${id}`),
  },
  promo_codes: {
    list: () => api.get<PromoCode[]>("/admin/promo_codes"),
    create: (input: PromoInput) => api.post<PromoCode>("/admin/promo_codes", input),
    update: (id: number, input: PromoInput) => api_request<PromoCode>("PUT", `/admin/promo_codes/${id}`, input),
    remove: (id: number) => api_request<{ deleted: boolean }>("DELETE", `/admin/promo_codes/${id}`),
  },
  airports: {
    list: () => api.get<AdminAirport[]>("/admin/airports"),
    create: (input: AirportInput) => api.post<AdminAirport>("/admin/airports", input),
    update: (id: number, input: AirportInput) => api_request<AdminAirport>("PUT", `/admin/airports/${id}`, input),
    remove: (id: number) => api_request<{ deleted: boolean }>("DELETE", `/admin/airports/${id}`),
  },
};
