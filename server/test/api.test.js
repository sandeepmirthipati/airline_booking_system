import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, describe, test } from 'node:test';

const dir = mkdtempSync(path.join(tmpdir(), 'atb-'));
process.env.DB_PATH = path.join(dir, 'test.sqlite');
process.env.SESSION_SECRET = 'test-secret';

const { createApp } = await import('../src/app.js');
const { closeDb, getDb } = await import('../src/db.js');

let server;
let base;

before(async () => {
  server = createApp().listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  base = `http://127.0.0.1:${server.address().port}`;
});

after(() => {
  server?.close();
  closeDb();
  rmSync(dir, { recursive: true, force: true });
});

function futureDate(days) {
  const date = new Date();
  date.setDate(date.getDate() + days);
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 10);
}

async function send(pathname, { method = 'GET', body, cookie } = {}) {
  const response = await fetch(`${base}${pathname}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(cookie ? { Cookie: cookie } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await response.json();
  const setCookie = response.headers.getSetCookie?.() || [];
  const nextCookie = setCookie.map((item) => item.split(';')[0]).join('; ') || cookie || '';
  return { status: response.status, data, cookie: nextCookie };
}

function seats(flightNumber, date) {
  return getDb()
    .prepare(
      `SELECT seats_remaining FROM inventory i
       JOIN flights f ON f.flight_id = i.flight_id
       WHERE f.flight_number = ? AND i.travel_date = ?`,
    )
    .get(flightNumber, date)?.seats_remaining;
}

describe('airline api', { concurrency: 1 }, () => {
test('registers a passenger and rejects a duplicate email', async () => {
  const created = await send('/api/auth/register', {
    method: 'POST',
    body: { name: 'Test Traveller', email: 'traveller@example.com', password: 'Secret@123' },
  });
  assert.equal(created.status, 201);
  assert.equal(created.data.user.role, 'passenger');

  const duplicate = await send('/api/auth/register', {
    method: 'POST',
    body: { name: 'Test Traveller', email: 'traveller@example.com', password: 'Secret@123' },
  });
  assert.equal(duplicate.status, 409);
});

test('login with a wrong password is denied', async () => {
  const denied = await send('/api/auth/login', {
    method: 'POST',
    body: { email: 'sandeep@lendi.ac.in', password: 'wrong-password' },
  });
  assert.equal(denied.status, 401);
  assert.equal(denied.data.message, 'Email or password is incorrect.');
});

test('search returns VGA to HYD flights and rejects a past date or unknown route', async () => {
  const date = futureDate(10);
  const found = await send(`/api/flights/search?origin=VGA&destination=HYD&date=${date}`);
  assert.equal(found.status, 200);
  assert.ok(found.data.flights.length >= 2);
  assert.ok(found.data.flights.every((flight) => flight.baseFare && flight.durationMinutes));

  const past = await send('/api/flights/search?origin=VGA&destination=HYD&date=2020-01-01');
  assert.equal(past.status, 400);
  assert.match(past.data.fields.date, /past/);

  const empty = await send(`/api/flights/search?origin=VGA&destination=GOI&date=${date}`);
  assert.equal(empty.status, 200);
  assert.deepEqual(empty.data.flights, []);
});

test('booking, declined payment, ownership and cancellation follow the seat rules', async () => {
  const date = futureDate(12);
  const login = await send('/api/auth/login', {
    method: 'POST',
    body: { email: 'sandeep@lendi.ac.in', password: 'Sandeep@123' },
  });
  const cookie = login.cookie;
  const results = await send(`/api/flights/search?origin=VGA&destination=HYD&date=${date}`);
  const flight = results.data.flights.find((item) => item.flightNumber === 'AR101');
  const before = seats('AR101', date);

  const declined = await send('/api/bookings', {
    method: 'POST',
    cookie,
    body: bookingBody(flight.flightId, date, '0000123412341234'),
  });
  assert.equal(declined.status, 201);
  assert.equal(declined.data.booking.status, 'failed');
  assert.equal(declined.data.booking.pnr, null);
  assert.equal(seats('AR101', date), before);

  const confirmed = await send('/api/bookings', {
    method: 'POST',
    cookie,
    body: bookingBody(flight.flightId, date, '4242424242424242'),
  });
  assert.equal(confirmed.status, 201);
  assert.equal(confirmed.data.booking.status, 'confirmed');
  assert.match(confirmed.data.booking.pnr, /^[A-Z0-9]{6}$/);
  assert.equal(seats('AR101', date), before - 1);
  assert.equal(confirmed.data.booking.totalFare, Math.round(flight.baseFare * 1.05 * 100) / 100);

  const other = await send('/api/auth/login', {
    method: 'POST',
    body: { email: 'traveller@example.com', password: 'Secret@123' },
  });
  const foreign = await send(`/api/bookings/${confirmed.data.booking.pnr}`, { cookie: other.cookie });
  assert.equal(foreign.status, 403);

  const cancelled = await send(`/api/bookings/${confirmed.data.booking.bookingId}/cancel`, {
    method: 'POST',
    cookie,
  });
  assert.equal(cancelled.status, 200);
  assert.equal(cancelled.data.booking.status, 'cancelled');
  assert.equal(seats('AR101', date), before);
});

test('a flight with no seats cannot be confirmed', async () => {
  const date = futureDate(15);
  const login = await send('/api/auth/login', {
    method: 'POST',
    body: { email: 'sandeep@lendi.ac.in', password: 'Sandeep@123' },
  });
  const results = await send(`/api/flights/search?origin=VGA&destination=MAA&date=${date}`);
  const soldOut = results.data.flights.find((item) => item.flightNumber === 'AR077');
  assert.equal(soldOut.seatsRemaining, 0);
  const rejected = await send('/api/bookings', {
    method: 'POST',
    cookie: login.cookie,
    body: bookingBody(soldOut.flightId, date, '4242424242424242'),
  });
  assert.equal(rejected.status, 409);
  assert.equal(rejected.data.booking, undefined);
});

test('two requests cannot take the same last seat', async () => {
  const date = futureDate(20);
  const admin = await send('/api/auth/login', {
    method: 'POST',
    body: { email: 'admin@lendi.ac.in', password: 'Admin@123' },
  });
  const created = await send('/api/admin/flights', {
    method: 'POST',
    cookie: admin.cookie,
    body: {
      flightNumber: 'AR999',
      airline: 'Aarohi Air',
      originCode: 'VGA',
      destinationCode: 'DEL',
      departureTime: '08:00',
      arrivalTime: '10:30',
      baseFare: 5000,
      capacity: 1,
      active: true,
    },
  });
  const passenger = await send('/api/auth/login', {
    method: 'POST',
    body: { email: 'sandeep@lendi.ac.in', password: 'Sandeep@123' },
  });
  const body = bookingBody(created.data.flight.flightId, date, '5555444433331111');
  const [first, second] = await Promise.all([
    send('/api/bookings', { method: 'POST', cookie: passenger.cookie, body }),
    send('/api/bookings', { method: 'POST', cookie: passenger.cookie, body }),
  ]);
  const statuses = [first.status, second.status].sort();
  assert.deepEqual(statuses, [201, 409]);
  const confirmed = [first, second].find((item) => item.status === 201);
  assert.equal(confirmed.data.booking.status, 'confirmed');
  assert.equal(seats('AR999', date), 0);
});

});

function bookingBody(flightId, travelDate, cardNumber) {
  return {
    flightId,
    travelDate,
    passengers: [{ fullName: 'M. Sandeep', age: 20, gender: 'Male', contact: '9876543210' }],
    payment: { cardNumber, cardName: 'M Sandeep', expiry: '12/30', cvv: '123' },
  };
}
