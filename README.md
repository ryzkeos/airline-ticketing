# airline-ticketing

a local airline ticketing system built around a clean seat array design.

## about

airline-ticketing is a school project that covers the full flow of a real airline ticketing system: flight search, seat selection, booking, simulated payment, tickets, check in, and an admin console.

the main idea is the array design. all seat logic lives in one backend module named `seat_array`:

- each aircraft layout is a 2d array of rows by columns. a seat is read by index `(row, col)`, and aisle gaps are cells marked `not_a_seat`.
- seats are stored as rows in sqlite, loaded into a 2d array per flight, and the array is rebuilt after every change.
- every seat change runs in one database transaction with a conditional update, so a seat can never be double booked.
- holds sit in a queue array ordered by expiry, and a held seat is released after 10 minutes.
- flights are kept in an array sorted by departure time. a search uses binary search to cut out the date range, then filters that slice.
- each flight has a ticket array sorted by seat number, so finding a passenger by seat uses binary search.

this project runs locally only. there is no deployment or hosting setup. payment is simulated.

## installation

requirements: node 20 or newer.

```
cd airline-ticketing-v0.1/backend
cp .env.example .env
npm install
npm run seed

cd ../frontend
npm install
```

`npm run seed` creates the first admin from the `SEED_ADMIN_*` values in `.env`. change the password before you use it.

## usage

run the backend and the frontend in two terminals:

```
cd airline-ticketing-v0.1/backend
npm run dev

cd airline-ticketing-v0.1/frontend
npm run dev
```

open http://localhost:5173. the frontend proxies `/api` to the backend on port 4000, so the session cookie stays on one origin.

other scripts, in both folders:

| script | what it does |
| --- | --- |
| `npm test` | runs the tests |
| `npm run typecheck` | checks the types |
| `npm run build` | builds for production |

### roles

there are two roles, admin and user. roles are enforced by the backend only. the first admin comes from the seed script, and an admin can promote another user with `POST /api/admin/users/:id/promote`.

### admin screens (phase 2)

an admin sees an admin link with these screens: airports, aircraft, flights, and taxes and promos.

- aircraft: cabins are entered as rows and a seats per row pattern like `2-4-2`. the seat map preview comes from the same `seat_array` code that flights use. the layout of an aircraft cannot change once a flight uses it.
- flights: times are typed in the airport time zone and stored as utc. duration is worked out by the backend. every class of the aircraft needs a price and a fare rule. deleting a flight is a soft delete, and is refused while it has active tickets.
- taxes and promos: percent values are whole numbers up to 100, fixed values are money. a promo code that was used cannot be deleted.

### password reset

password reset is a draft and is not secure. it is off by default (`FEATURE_PASSWORD_RESET=false`). keep it off.

### money

all money is stored as integer cents, so `1250` means 12.50. the frontend formats it for display.

### notes on the data model

the tables follow the data model list. a few things were added because a rule needs them:

- `session`: server side cookie sessions.
- `passenger.linked_adult_id`: links an infant to an adult on the same booking.
- `tax_fee_config.category`: tells a tax from a fee, because a booking stores them separately.
- `audit_log.details`: a short json note of what changed.

## credits

- author: arkeos-kzenon
- stack: react, typescript, vite, node, express, sqlite
- published: 2026

## version history

- v0.1 (in development)
  - phase 2: admin airports, aircraft with seat map preview, flights with pricing and fare rules, taxes, fees and promo codes.
  - phase 1: project setup, data model, seat_array module, auth, and the frontend foundation with login, sign up, profile, and the password reset draft screen.
