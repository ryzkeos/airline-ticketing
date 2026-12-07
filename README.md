# Airline Ticketing

A local airline ticketing system built around a clean seat array design.

## About

Airline Ticketing is a school project that covers the full flow of a real airline ticketing system: flight search, seat selection, booking, simulated payment, tickets, check in and an admin console.

The main idea is the array design. Every seat rule lives in one backend module called seat_array. Each aircraft layout is a two dimensional array of rows and columns, a seat is read by index and the aisle gaps are cells marked as not a seat. The seats are stored as rows in SQLite, loaded into a two dimensional array per flight and rebuilt after every change. Every seat change runs in one database transaction with a conditional update, so a seat can never be double booked. Holds sit in a queue ordered by expiry, and a held seat is released after ten minutes. Flights are kept in an array sorted by departure time, so a search uses binary search to cut out the date range before it filters, and each flight has a ticket array sorted by seat number, so finding a passenger by seat is a binary search too.

Visitors who are not logged in see a landing page with an animated sky of airplanes and dialogs for logging in and signing up. After login the home page lists every open flight, and the search box matches the flight number, the airline, the city or the airport, with filters for the trip type, the airports, the dates, the passengers, the class, the price and the sort order. Picking a seat opens the seat map, the passenger details follow, and the payment is simulated: any valid card is accepted and one test card is always declined so the failure path can be tried. Each passenger then gets a ticket with a QR code. My bookings handles the cancel with a refund preview, the check in and the notifications about delays and cancellations.

Admins get the airports, the aircraft with the seat map preview, the flights with pricing and fare rules, the taxes, fees and promo codes, the dashboard with the revenue and the seat use, the flight tickets with the manifest, the seat blocking, the customers, the ticket search and the CSV exports. Roles are enforced by the backend only, and the frontend never decides access. All money is stored as integer cents.

This project runs locally only, there is no deployment or hosting setup. The detailed reference for the screens, the pricing and refund rules and the data model lives in docs/airline-ticketing-reference.md.

## Credits

- Author: ryzkeos
- Published: November 22, 2026
- Built with: React, TypeScript, Vite, Node.js, Express, SQLite

## Version history

### v0.1 (2026-11-22) Project Setup, Data Model And Seat Array

- Set up the project, the full SQLite schema for the data model and the shared domain enums.
- Added the seat_array module with the layout builder, the seat store, the hold queue and the binary search helpers.
- Added auth with roles, the api skeleton, the shared error shape and the seed script for the first admin.

### v0.2 (2026-11-23) Admin Catalog

- Added the admin airports, the aircraft with the seat map preview and the flight CRUD with pricing and fare rules.
- Added the admin taxes, fees and promo codes with the live preview.

### v0.3 (2026-11-24) Flight Search And Seat Selection

- Added the flight search with the date range filters, the flight details, the seat map and the hold countdown.
- Added the seat extras for window, aisle, exit row and legroom, and the exit rows on the aircraft.

### v0.4 (2026-11-24) Booking, Payment And Tickets

- Added the booking price calculation with the child and infant fares, the taxes, the fees and the promo codes.
- Added the booking page, the simulated payment, the tickets with the QR code and the list of my bookings.

### v0.5 (2026-11-24) Cancel, Check In And Flight Status

- Added the refund rules for a passenger cancel and an airline cancel.
- Added the cancel with the refund preview, the check in, the flight status changes and the notifications.

### v0.6 (2026-11-25) Admin Dashboard And Flight Tickets

- Added the admin dashboard with the revenue, the tickets sold, the seat use, the top routes and the CSV exports.
- Added the flight tickets with the manifest, the seat blocking, the customers and the ticket search.

### v0.7 (2026-11-25) Landing Page And Dialogs

- Added the animated landing page with the login and sign up dialogs, and hid the header on that page.
- Simplified the header with the profile menu, moved the bookings actions into it and made the notifications plain.

### v0.8 (2026-11-26) Title Case, Mobile Refinements And Profile Pictures

- Made the interface, the api messages and the seed data follow the title case rule.
- Added the profile picture with upload, change and remove, and the plane logo as the browser tab icon.
- Refined the small screen layouts for the header, the seats, the booking, the details, the profile and the admin navigation.
- Allowed the cors and the preflight for other devices.

### v0.9 (2026-12-07) Home Flights Redesign

- Redesigned the home flight list with a search hero, a results bar with active search chips, and boarding pass style flight cards with a route line, city names, next day note and a skeleton loading state.
- Added `npm run seed:refresh` in the backend, which deletes the database and seeds again so every sample date is placed from today. The normal seed now says when every flight is in the past.
- Added a greeting, destination quick picks, sort pills and Cheapest and Fastest tags to the home flight list.
