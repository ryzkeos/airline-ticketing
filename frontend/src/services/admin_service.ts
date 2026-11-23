import type { AdminAirport, AirportInput } from "../types/api_types";
import { api, api_request } from "./api_service";

export const admin_service = {
  airports: {
    list: () => api.get<AdminAirport[]>("/admin/airports"),
    create: (input: AirportInput) => api.post<AdminAirport>("/admin/airports", input),
    update: (id: number, input: AirportInput) => api_request<AdminAirport>("PUT", `/admin/airports/${id}`, input),
    remove: (id: number) => api_request<{ deleted: boolean }>("DELETE", `/admin/airports/${id}`),
  },
};
