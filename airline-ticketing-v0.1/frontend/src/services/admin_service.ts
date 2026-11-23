import type { AdminAirport, AirportInput } from "../types/api_types";
import type { AdminAircraft, AircraftDetail, AircraftInput, Cabin, LayoutPreview } from "../types/seat_types";
import type { FlightDetail, FlightFilters, FlightInput, FlightListItem } from "../types/flight_types";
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
  },
  airports: {
    list: () => api.get<AdminAirport[]>("/admin/airports"),
    create: (input: AirportInput) => api.post<AdminAirport>("/admin/airports", input),
    update: (id: number, input: AirportInput) => api_request<AdminAirport>("PUT", `/admin/airports/${id}`, input),
    remove: (id: number) => api_request<{ deleted: boolean }>("DELETE", `/admin/airports/${id}`),
  },
};
