import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { create_app } from "../src/app.js";
import type { Environment } from "../src/config/environment.js";
import type { Db } from "../src/infrastructure/database/connection.js";

/**
 * fills an empty database with sample airports, aircraft, flights, prices, promos and bookings.
 * it talks to the real api of the app (in process, on a free port), so every rule that
 * applies to real use also applies to the sample data.
 */

const AIRPORTS = [
  { code: "MNL", name: "Ninoy Aquino International", city: "Manila", country: "Philippines", timezone: "Asia/Manila" },
  { code: "CEB", name: "Mactan-Cebu International", city: "Cebu", country: "Philippines", timezone: "Asia/Manila" },
  { code: "DVO", name: "Francisco Bangoy International", city: "Davao", country: "Philippines", timezone: "Asia/Manila" },
  { code: "CRK", name: "Clark International", city: "Clark", country: "Philippines", timezone: "Asia/Manila" },
  { code: "SIN", name: "Changi", city: "Singapore", country: "Singapore", timezone: "Asia/Singapore" },
  { code: "HKG", name: "Hong Kong International", city: "Hong Kong", country: "Hong Kong", timezone: "Asia/Hong_Kong" },
];

const WIDE_CABINS = [
  { class: "first", start_row: 1, end_row: 2, columns_layout: "1-2-1" },
  { class: "business", start_row: 3, end_row: 6, columns_layout: "2-2-2" },
  { class: "premium_economy", start_row: 7, end_row: 10, columns_layout: "2-4-2" },
  { class: "economy", start_row: 11, end_row: 20, columns_layout: "3-3-3" },
];
const SMALL_CABINS = [
  { class: "business", start_row: 1, end_row: 3, columns_layout: "2-2" },
  { class: "economy", start_row: 4, end_row: 12, columns_layout: "3-3" },
];

const fare = (class_name: string, base_price: number, refundable = true) => ({
  class: class_name, base_price, cabin_baggage_kg: class_name === "economy" ? 7 : 10,
  checked_baggage_kg: { first: 40, business: 30, premium_economy: 25, economy: 20 }[class_name] ?? 20,
  is_refundable: refundable, refund_percent: refundable ? 70 : 0, change_fee: refundable ? 100000 : 0,
});

/** "2026-11-24T09:30" in the time zone of an airport, for a moment given as UTC. */
function local_text(at: Date, timezone: string): string {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", { timeZone: timezone, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" })
      .formatToParts(at).map((p) => [p.type, p.value]),
  );
  return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}`;
}

class Client {
  private cookie = "";
  constructor(private base: string) {}
  async call(method: string, path: string, body?: unknown) {
    const res = await fetch(this.base + path, {
      method, headers: { "content-type": "application/json", ...(this.cookie ? { cookie: this.cookie } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const set = res.headers.getSetCookie?.()[0];
    if (set) this.cookie = set.split(";")[0] ?? "";
    const json = (await res.json().catch(() => ({}))) as { data?: any; error?: { message: string; details?: unknown } };
    if (!res.ok) throw new Error(`${method} ${path} failed (${res.status}): ${json.error?.message ?? "no message"} ${JSON.stringify(json.error?.details ?? "")}`);
    return json.data;
  }
}

export interface SampleResult { airports: number; flights: number; bookings: number; customers: number }

export async function seed_sample_data(db: Db, env: Environment, now = new Date()): Promise<SampleResult | "skipped"> {
  const existing = db.prepare("SELECT COUNT(*) AS n FROM flight").get() as { n: number };
  if (existing.n > 0) return "skipped";

  const server: Server = create_app({ db, env }).listen(0);
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  try {
    const admin = new Client(base);
    await admin.call("POST", "/api/auth/login", { email: env.SEED_ADMIN_EMAIL, password: env.SEED_ADMIN_PASSWORD });

    const airport_id: Record<string, number> = {};
    const zone: Record<string, string> = {};
    for (const a of AIRPORTS) { airport_id[a.code] = (await admin.call("POST", "/api/admin/airports", a)).id; zone[a.code] = a.timezone; }
    const wide = (await admin.call("POST", "/api/admin/aircraft", { model: "Airbus A330-300", registration: "RP-C3301", cabins: WIDE_CABINS, exit_rows: "8,15" })).id;
    const small = (await admin.call("POST", "/api/admin/aircraft", { model: "Airbus A320", registration: "RP-C3202", cabins: SMALL_CABINS, exit_rows: "6,7" })).id;

    await admin.call("POST", "/api/admin/tax_fees", { name: "VAT", category: "tax", type: "percent", value: 12, applies_to: "fare" });
    await admin.call("POST", "/api/admin/tax_fees", { name: "Airport Terminal Fee", category: "fee", type: "fixed", value: 75000, applies_to: "total" });
    await admin.call("POST", "/api/admin/tax_fees", { name: "Fuel Surcharge", category: "fee", type: "fixed", value: 30000, applies_to: "per_passenger" });
    const valid_to = new Date(now.getTime() + 365 * 86_400_000).toISOString().slice(0, 10);
    const valid_from = new Date(now.getTime() - 30 * 86_400_000).toISOString().slice(0, 10);
    await admin.call("POST", "/api/admin/promo_codes", { code: "WELCOME10", discount_type: "percent", value: 10, valid_from, valid_to, max_uses: 100 });
    await admin.call("POST", "/api/admin/promo_codes", { code: "SAVE500", discount_type: "fixed", value: 50000, valid_from, valid_to, max_uses: 20 });

    // flights are placed relative to today, so the sample data is always in the future.
    let next_number = 100;
    async function add_flight(from: string, to: string, days: number, hour: number, minutes: number, aircraft_id: number, prices: [string, number, boolean?][], extra: Record<string, unknown> = {}) {
      const departure = new Date(now.getTime() + days * 86_400_000);
      departure.setUTCHours(hour, 0, 0, 0);
      const at = (offset_min: number, code: string) => local_text(new Date(departure.getTime() + offset_min * 60_000), zone[code] as string);
      next_number += 1;
      const flight = await admin.call("POST", "/api/admin/flights", {
        flight_number: `PR${next_number}`, airline: "Sample Air", aircraft_id,
        origin_airport_id: airport_id[from], destination_airport_id: airport_id[to],
        departure_local: at(0, from), boarding_local: at(-40, from), checkin_open_local: at(-24 * 60, from), checkin_close_local: at(-60, from),
        arrival_local: at(minutes, to), terminal: "3", gate: `B${next_number % 20}`, meal_service: minutes > 150 ? "Meal" : "Snack",
        pricing: prices.map(([c, p, r]) => fare(c, p, r ?? true)),
        seat_extras: [{ type: "window", fee: 20000 }, { type: "aisle", fee: 15000 }, { type: "exit_row", fee: 50000 }, { type: "extra_legroom", fee: 60000 }],
        ...extra,
      });
      return flight.id as number;
    }
    const domestic: [string, number, boolean?][] = [["business", 650000], ["economy", 250000]];
    const intl: [string, number, boolean?][] = [["first", 3200000], ["business", 1800000], ["premium_economy", 1100000], ["economy", 650000, false]];

    const f_mnl_ceb = await add_flight("MNL", "CEB", 3, 1, 95, small, domestic);
    const f_ceb_mnl = await add_flight("CEB", "MNL", 7, 9, 95, small, domestic);
    const f_mnl_dvo = await add_flight("MNL", "DVO", 4, 2, 110, small, domestic);
    const f_dvo_mnl = await add_flight("DVO", "MNL", 8, 5, 110, small, domestic);
    const f_mnl_sin = await add_flight("MNL", "SIN", 5, 0, 215, wide, intl);
    const f_sin_mnl = await add_flight("SIN", "MNL", 9, 12, 225, wide, intl);
    const f_mnl_hkg = await add_flight("MNL", "HKG", 6, 3, 135, wide, intl);
    const f_hkg_mnl = await add_flight("HKG", "MNL", 10, 8, 140, wide, intl);
    const f_crk_ceb = await add_flight("CRK", "CEB", 2, 4, 100, small, domestic);
    const f_ceb_dvo = await add_flight("CEB", "DVO", 12, 6, 85, small, domestic);
    const f_delayed = await add_flight("MNL", "CEB", 1, 6, 95, small, domestic);
    const f_cancelled = await add_flight("MNL", "CRK", 2, 7, 45, small, domestic);

    // customers and bookings
    const password = env.SEED_SAMPLE_PASSWORD;
    const people = [
      { first_name: "Ana", last_name: "Reyes", email: "ana.reyes@example.com" },
      { first_name: "Ben", last_name: "Santos", email: "ben.santos@example.com" },
      { first_name: "Carla", last_name: "Lim", email: "carla.lim@example.com" },
    ];
    const customers: Client[] = [];
    for (const p of people) {
      const c = new Client(base);
      await c.call("POST", "/api/auth/signup", { ...p, phone: "+63 917 000 0000", address: "Metro Manila", password });
      customers.push(c);
    }
    const passenger = (type: string, first: string, last: string, birth: string, n: number) => ({
      passenger_type: type, title: type === "adult" ? "mr" : "mx", first_name: first, last_name: last, date_of_birth: birth, gender: "male",
      nationality: "Filipino", id_type: "passport", id_number: `P${7000000 + n}`, id_expiry: "2100-01-01", issuing_country: "Philippines",
      email: "family@example.com", phone: "+63 917 000 0000", address: "Metro Manila", emergency_contact_name: "Contact Person", emergency_contact_phone: "+63 917 111 1111",
    });
    const card = (name: string) => ({ method: "card", card_name: name, card_number: "4242 4242 4242 4242", card_expiry: "12/99", card_cvv: "123" });
    const contact = (c: { first_name: string; last_name: string; email: string }) => ({ contact_name: `${c.first_name} ${c.last_name}`, contact_email: c.email, contact_phone: "+63 917 000 0000", contact_address: "Metro Manila" });
    let bookings = 0;
    async function book(who: number, trip_type: string, legs: [number, string[]][], passengers: any[], promo_code?: string) {
      const client = customers[who] as Client;
      const person = people[who] as (typeof people)[number];
      for (const [flight_id, seats] of legs) await client.call("POST", `/api/flights/${flight_id}/seats/hold`, { seats });
      await client.call("POST", "/api/bookings", {
        trip_type, legs: legs.map(([flight_id, seats]) => ({ flight_id, seats })), passengers, contact: contact(person),
        payment: card(`${person.first_name} ${person.last_name}`), ...(promo_code ? { promo_code } : {}),
      });
      bookings += 1;
    }
    await book(0, "round_trip", [[f_mnl_ceb, ["4A", "4B"]], [f_ceb_mnl, ["4A", "4B"]]], [passenger("adult", "Ana", "Reyes", "1990-04-12", 1), passenger("adult", "Luis", "Reyes", "1988-09-30", 2)], "WELCOME10");
    await book(1, "one_way", [[f_mnl_sin, ["11A", "11B"]]], [passenger("adult", "Ben", "Santos", "1985-02-02", 3), passenger("child", "Mia", "Santos", "2018-05-05", 4), passenger("infant", "Leo", "Santos", "2025-10-01", 5)]);
    await book(2, "one_way", [[f_mnl_dvo, ["1A"]]], [passenger("adult", "Carla", "Lim", "1992-07-07", 6)], "SAVE500");
    await book(2, "one_way", [[f_mnl_hkg, ["3A", "3B"]]], [passenger("adult", "Carla", "Lim", "1992-07-07", 6), passenger("adult", "Dan", "Lim", "1991-03-03", 7)]);
    // one booking on the flight that is cancelled later, so the airline refund path has data.
    await book(0, "one_way", [[f_cancelled, ["4C"]]], [passenger("adult", "Ana", "Reyes", "1990-04-12", 1)]);
    await book(1, "one_way", [[f_delayed, ["5A"]]], [passenger("adult", "Ben", "Santos", "1985-02-02", 3)]);

    // an almost full flight: block most economy seats, leaving a few free.
    const map = await admin.call("GET", `/api/admin/flights/${f_crk_ceb}/manifest`);
    const free_economy: string[] = [];
    for (const row of map.seat_map.cells as { type: string; class?: string; state?: string; label?: string }[][]) {
      for (const cell of row) if (cell.type === "seat" && cell.class === "economy" && cell.state === "available") free_economy.push(cell.label as string);
    }
    const to_block = free_economy.slice(0, Math.max(0, free_economy.length - 3));
    for (let i = 0; i < to_block.length; i += 12) await admin.call("POST", `/api/admin/flights/${f_crk_ceb}/seats/block`, { seats: to_block.slice(i, i + 12) });

    await admin.call("PUT", `/api/admin/flights/${f_delayed}/status`, { status: "delayed", delay_minutes: 45, reason: "Late Arriving Aircraft" });
    await admin.call("PUT", `/api/admin/flights/${f_cancelled}/status`, { status: "cancelled", reason: "Aircraft Maintenance" });
    void [f_dvo_mnl, f_sin_mnl, f_hkg_mnl, f_ceb_dvo];

    return { airports: AIRPORTS.length, flights: next_number - 100, bookings, customers: people.length };
  } finally {
    server.close();
  }
}
