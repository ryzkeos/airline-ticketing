import type { Airport } from "../types/api_types";
import type { HeldSeat, PublicFlight, SearchFlight, SearchParams, SeatsView } from "../types/search_types";
import { api, api_request } from "./api_service";

export const flight_service = {
  airports: () => api.get<Airport[]>("/airports"),

  search: (params: SearchParams) => {
    const query = new URLSearchParams({ passengers: String(params.passengers), sort: params.sort, flex: String(params.flex) });
    for (const key of ["q", "origin", "destination", "date"] as const) {
      if (params[key].trim()) query.set(key, params[key].trim());
    }
    if (params.seat_class) query.set("seat_class", params.seat_class);
    // the form asks for pesos, the api wants cents
    const pesos = Number(params.max_price);
    if (params.max_price.trim() !== "" && Number.isFinite(pesos) && pesos >= 0) query.set("max_price", String(Math.round(pesos * 100)));
    return api_request<SearchFlight[]>("GET", `/flights/search?${query.toString()}`);
  },

  get: (id: number) => api.get<PublicFlight>(`/flights/${id}`),
  seats: (id: number) => api.get<SeatsView>(`/flights/${id}/seats`),
  hold_seats: (id: number, seats: string[]) => api.post<{ held: HeldSeat[] }>(`/flights/${id}/seats/hold`, { seats }),
  release_seats: (id: number) => api.post<{ released: number }>(`/flights/${id}/seats/release`, {}),
};
