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

`npm run seed` creates the first admin from the `SEED_ADMIN_*` values in `.env`, then fills an empty database with sample data: 6 airports, 2 aircraft, 12 flights (one delayed, one cancelled, one almost full), tax and fee settings, promo codes `WELCOME10` and `SAVE500`, 3 customers and 6 bookings. it is safe to run again, and it skips the sample data when flights already exist. change the passwords before you use it for anything real.

| account | email | password |
| --- | --- | --- |
| admin | `SEED_ADMIN_EMAIL` (default admin@example.com) | `SEED_ADMIN_PASSWORD` |
| customers | ana.reyes@, ben.santos@, carla.lim@example.com | `SEED_SAMPLE_PASSWORD` |

## usage

run the backend and the frontend in two terminals:

```
cd airline-ticketing-v0.1/backend
npm run dev

cd airline-ticketing-v0.1/frontend
npm run dev
```

open http://localhost:6002. the frontend listens on port 6002 and the backend on port 4002, both on host 0.0.0.0 (all network interfaces), so other devices can reach them by the machine address. the frontend proxies `/api` to the backend, so the session cookie stays on one origin. change `PORT` and `HOST` in the backend `.env` if you need other values.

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

### user flow

visitors who are not logged in see a landing page without a header: an animated sky of airplanes, the title Airline Ticketing, a Get Started button and a Create an Account button. Get Started opens the login dialog and Create an Account opens the sign up dialog, both over a blurred page. the sign up dialog has a password help button, a re-enter password field, and shows messages under a field only when it has an error. the addresses `/login` and `/signup` open the same page with the dialog already open. the password reset page is still at `/password_reset`, but no screen links to it.

after login the home page lists every open flight, one row per flight. the search box (search icon at the right) matches flight number, airline, city or airport, and the filter button opens the filters: trip type, airports, dates (with a flexible date range), passengers, class, price and sort. the header has the brand, my bookings, notifications, the theme toggle and a profile div (avatar with initials, name, chevron) that opens a menu with profile, admin (admins only) and log out. the old `/search` address redirects to the home page. pick seats on the seat map, fill in passengers, then pay. a held seat is kept for 10 minutes. payment is simulated: any valid card is accepted, and card number `4000 0000 0000 0002` is declined so you can test the failure path. a declined payment keeps the booking and seats held, and you can retry. after payment each passenger gets a ticket with a qr code. my bookings lets you cancel (with a refund preview), check in, and read notifications about delays and cancellations.

### pricing and refund rules

- a seat costs the class base price plus extras: window, aisle, exit row, extra legroom (the first row of each cabin).
- child pays 75 percent of the fare, infant pays 10 percent and has no seat.
- percent taxes apply to the fare or the total. fixed fees apply once per booking, and per passenger fees apply once per ticket.
- a promo code discounts the subtotal, capped at the subtotal. taxes are not reduced.
- refundable fare: fare times the refund percent, minus the change fee (never below 0). not refundable: only the taxes share comes back. when the airline cancels a flight, the fare, seat fee and taxes share come back. an infant is cancelled with the adult.

### admin screens (phase 6)

- dashboard: net revenue, tickets sold, customers, seat use of upcoming flights, top routes, recent bookings, and csv export of bookings and customers.
- flight tickets (from the flights list): every ticket of a flight in seat order, status filter, seat map with passenger names, block and unblock seats, csv export of the manifest.
- find tickets: search by ticket number, pnr or passenger name.
- customers: search, spend, and bookings of each customer.
- flights list: change status (delay, boarding, departed, arrived, cancel). cancelling a flight refunds all tickets and notifies the customers.

csv cells that start with `=`, `+`, `-` or `@` get a leading quote, so a spreadsheet does not run them as formulas.

### password reset

password reset is a draft and is not secure. it is off by default (`FEATURE_PASSWORD_RESET=false`). keep it off.

### text style

headers, labels, placeholders, buttons and other short ui text (one or two sentences or phrases) use title case, and so does the sample data. longer explanations use normal sentence case. error messages that come from the backend API are shown as they are sent.

### money

all money is stored as integer cents, so `1250` means 12.50. the frontend formats it for display.

### notes on the data model

the tables follow the data model list. a few things were added because a rule needs them:

- `session`: server side cookie sessions.
- `passenger.linked_adult_id`: links an infant to an adult on the same booking.
- `tax_fee_config.category`: tells a tax from a fee, because a booking stores them separately.
- `audit_log.details`: a short json note of what changed.
- `aircraft.exit_rows`: which rows are exit rows, because the exit row fee depends on it.
- `booking.promo_code` and the `booking_leg` table: the code used, and which flight each leg of a booking is.

## credits

- author: arkeos-kzenon
- stack: react, typescript, vite, node, express, sqlite
- published: 2026

## version history

- v0.1 (in development)
  - phase 6: admin dashboard, flight tickets, seat blocking, customers, ticket search, csv export, full sample seed.
  - phase 5: cancel with refund preview, check in, flight status changes, notifications.
  - phase 4: booking, simulated payment, tickets with qr code, my bookings.
  - phase 3: flight search and seat selection with hold countdown.
  - phase 2: admin airports, aircraft with seat map preview, flights with pricing and fare rules, taxes, fees and promo codes.
  - phase 1: project setup, data model, seat_array module, auth, and the frontend foundation with login, sign up, profile, and the password reset draft screen.

## Profile Picture

on the profile page a user can upload, change or remove a profile photo (png, jpeg or webp, up to 2 MB). the backend checks the real file type from the first bytes, stores the image in the `user_avatar` table, and serves it only to its owner at `GET /api/auth/avatar`. the user object has `avatar_version`, which changes with the picture so browsers refresh it. the photo shows in the header profile div and on the profile page, with the initials as the fallback.

## Other Devices

the servers listen on 0.0.0.0 (backend 4002, frontend 6002). from another device on the same network open `http://<host machine address>:6002`. the page talks to the api through the dev server proxy, so the login cookie keeps working. to call the backend directly from another origin, the backend sends cors headers (with credentials) to allowed origins: `FRONTEND_ORIGIN` entries, `*`, the same host name, or, outside production, localhost and private network addresses. set `VITE_API_URL` in the frontend to point the page at a backend address.
