# Airline Ticket Booking System

Academic web prototype for the OOASE mini project. Passengers search sample flights, enter traveller details, pay through a simulated card check, and receive a PNR. An administrator maintains schedules, fares and seat capacity.

Live airline inventory and real card networks are outside this prototype, matching the report.

## Stack

| Layer | Choice | Why |
| --- | --- | --- |
| Interface | React (Vite) | The five booking screens, plus bookings and admin |
| Application | Node.js and Express | Validation, fares, seat holds and role checks |
| Data | SQLite (`node:sqlite`) | Relational tables from the report, no separate database install |

Supabase is hosted Postgres and needs a project URL and API key. This build uses SQLite so the viva works offline on a laptop. The tables (`users`, `flights`, `inventory`, `bookings`, `passengers`, `payments`) follow the report and can be moved to Postgres later.

## Run

```bash
npm install
npm run dev
```

Open http://127.0.0.1:5173

```bash
npm test
```

## Demo accounts

| Role | Email | Password |
| --- | --- | --- |
| Passenger | sandeep@lendi.ac.in | Sandeep@123 |
| Administrator | admin@lendi.ac.in | Admin@123 |

Sample route: Visakhapatnam (VGA) to Hyderabad (HYD). Flight `AR077` (VGA to Chennai) has zero seats.

A card number starting with `0000` is declined. Any other 12–19 digit number is approved. The full card number is not stored.

## What the booking does

1. Validate the flight, date and passenger details.
2. Inside one database transaction, hold seats only if enough remain.
3. Price the base fare plus 5% tax.
4. Ask the simulated payment adapter.
5. On approval, confirm the booking and assign a unique PNR.
6. On decline, mark the payment failed and release the seats.

A passenger can open only their own PNR. Cancelling a confirmed booking restores the seats.
