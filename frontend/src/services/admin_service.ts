import type { AdminAirport, AirportInput } from "../types/api_types";
import type { AdminAircraft, AircraftDetail, AircraftInput, Cabin, LayoutPreview } from "../types/seat_types";
import { api, api_request } from "./api_service";

export const admin_service = {
  aircraft: {
    list: () => api.get<AdminAircraft[]>("/admin/aircraft"),
    get: (id: number) => api.get<AircraftDetail>(`/admin/aircraft/${id}`),
    preview: (cabins: Cabin[]) => api.post<LayoutPreview>("/admin/aircraft/preview", { cabins }),
    create: (input: AircraftInput) => api.post<AdminAircraft>("/admin/aircraft", input),
    update: (id: number, input: AircraftInput) => api_request<AdminAircraft>("PUT", `/admin/aircraft/${id}`, input),
    remove: (id: number) => api_request<{ deleted: boolean }>("DELETE", `/admin/aircraft/${id}`),
  },
  airports: {
    list: () => api.get<AdminAirport[]>("/admin/airports"),
    create: (input: AirportInput) => api.post<AdminAirport>("/admin/airports", input),
    update: (id: number, input: AirportInput) => api_request<AdminAirport>("PUT", `/admin/airports/${id}`, input),
    remove: (id: number) => api_request<{ deleted: boolean }>("DELETE", `/admin/airports/${id}`),
  },
};
