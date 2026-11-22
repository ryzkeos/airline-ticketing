# airline-ticketing

a local airline ticketing system built around a clean seat array design.

## about

airline-ticketing is a school project that covers the full flow of a real airline ticketing system: flight search, seat selection, booking, simulated payment, tickets, check in, and an admin console. all seat logic lives in one backend module named `seat_array`, which models each aircraft layout as a 2d array and keeps flights, holds, and tickets in sorted arrays with binary search.

this project runs locally only. there is no deployment or hosting setup.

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

## usage

```
cd airline-ticketing-v0.1/backend
npm run dev

cd airline-ticketing-v0.1/frontend
npm run dev
```

phase 1 includes the backend only. the frontend is added in later phases.

## credits

- author: arkeos-kzenon
- stack: react, typescript, vite, node, express, sqlite
- payment is simulated. no real payment service is used.

## version history

- v0.1: in development. phase 1: project setup, data model, seat_array module, auth.
