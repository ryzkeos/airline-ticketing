# Installation

How to set up and run the Airline Ticketing system.

## Prerequisites

- Node.js 22 or newer and npm.
- No database server is needed. The backend uses a local SQLite file.

## Setup

```bash
cd backend
npm install
cp .env.example .env
```

Edit `backend/.env` and set at least:

| Variable | What it does |
| --- | --- |
| `SEED_ADMIN_EMAIL` | the email of the first admin, created by `npm run seed` |
| `SEED_ADMIN_PASSWORD` | the password of that admin, change it |
| `SEED_ADMIN_FIRST_NAME`, `SEED_ADMIN_LAST_NAME` | the display name of that admin |
| `SEED_SAMPLE_PASSWORD` | the password of the sample customers, `ana.reyes@`, `ben.santos@` and `carla.lim@example.com` |
| `FRONTEND_ORIGIN` | the browser origin allowed by cors, `http://localhost:6002` |

The password reset is a draft and is not secure. Keep `FEATURE_PASSWORD_RESET=false`.

Then, in a second terminal:

```bash
cd frontend
npm install
cp .env.example .env
npm run dev
```

## Run

```bash
# backend
cd backend
npm run seed
npm run dev

# frontend, in a second terminal
cd frontend
npm run dev
```

- Backend: http://localhost:4002
- Frontend: http://localhost:6002
- The frontend proxies `/api` to the backend, so the session cookie stays on one origin and another device on the network only needs port 6002.
- The database is `backend/data/airline_ticketing.sqlite`.

## Checks

```bash
cd backend && npm test && npm run typecheck
cd frontend && npm test && npm run typecheck && npm run build
```

## Notes

- The seat hold lasts 10 minutes and the expired holds are swept every 30 seconds. Both values are in the env file.
- The detailed reference of the system is in `docs/airline-ticketing-reference.md`, and the development notes are in `docs/development`.
- The SQLite file and the uploads are local and are not committed. Delete the database file to recreate it on the next start.
