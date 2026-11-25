import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";
import type { PassengerCounts, SearchFlight } from "../types/search_types";

export type TripType = "one_way" | "round_trip";

export interface DraftLeg {
  flight: SearchFlight;
  /** seat labels held for this leg */
  seats: string[];
}

export interface BookingDraft {
  trip_type: TripType;
  passengers: PassengerCounts;
  legs: DraftLeg[];
}

interface DraftApi {
  draft: BookingDraft | null;
  start: (trip_type: TripType, passengers: PassengerCounts) => void;
  set_leg_flight: (index: number, flight: SearchFlight) => void;
  set_leg_seats: (index: number, seats: string[]) => void;
  /** the seats picked decide how many people travel */
  set_passengers: (passengers: PassengerCounts) => void;
  clear: () => void;
}

const DraftContext = createContext<DraftApi | null>(null);

/** the trip being built, kept in memory only. a page reload starts a new search, on purpose. */
export function BookingDraftProvider({ children }: { children: ReactNode }) {
  const [draft, set_draft] = useState<BookingDraft | null>(null);

  const start = useCallback((trip_type: TripType, passengers: PassengerCounts) => set_draft({ trip_type, passengers, legs: [] }), []);
  const set_leg_flight = useCallback(
    (index: number, flight: SearchFlight) =>
      set_draft((current) => {
        if (!current) return current;
        // choosing a flight again drops this leg's seats and every later leg
        const legs = current.legs.slice(0, index);
        legs[index] = { flight, seats: [] };
        return { ...current, legs };
      }),
    [],
  );
  const set_leg_seats = useCallback(
    (index: number, seats: string[]) =>
      set_draft((current) => {
        const leg = current?.legs[index];
        if (!current || !leg) return current;
        const legs = current.legs.slice();
        legs[index] = { ...leg, seats };
        return { ...current, legs };
      }),
    [],
  );
  const set_passengers = useCallback((passengers: PassengerCounts) => set_draft((current) => (current ? { ...current, passengers } : current)), []);
  const clear = useCallback(() => set_draft(null), []);

  const value = useMemo(() => ({ draft, start, set_leg_flight, set_leg_seats, set_passengers, clear }), [draft, start, set_leg_flight, set_leg_seats, set_passengers, clear]);
  return <DraftContext.Provider value={value}>{children}</DraftContext.Provider>;
}

export function use_booking_draft(): DraftApi {
  const value = useContext(DraftContext);
  if (!value) throw new Error("use_booking_draft needs a BookingDraftProvider");
  return value;
}
