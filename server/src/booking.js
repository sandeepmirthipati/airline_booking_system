import { randomInt } from 'node:crypto';
import { airportByCode, durationMinutes, getDb } from './db.js';

const TAX_RATE = 0.05;
const PNR_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export class HttpError extends Error {
  constructor(status, message, fields = undefined) {
    super(message);
    this.status = status;
    this.fields = fields;
  }
}

export class FareCalculator {
  static quote(baseFare, passengerCount) {
    const base = roundMoney(baseFare * passengerCount);
    const tax = roundMoney(base * TAX_RATE);
    return { baseFare: base, tax, totalFare: roundMoney(base + tax), taxRate: TAX_RATE };
  }
}

export class SimulatedPaymentAdapter {
  charge({ cardNumber, amount }) {
    const digits = String(cardNumber || '').replace(/\D/g, '');
    const approved = digits.length >= 12 && digits.length <= 19 && !digits.startsWith('0000');
    return {
      approved,
      amount,
      reference: approved ? `SIM${randomInt(100000, 999999)}` : null,
      last4: digits.slice(-4),
      message: approved
        ? 'Payment approved by the simulated gateway.'
        : 'Payment was declined by the simulated gateway.',
    };
  }
}

export function todayISO(now = new Date()) {
  const local = new Date(now.getTime() - now.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 10);
}

export function publicUser(row) {
  if (!row) return null;
  return {
    userId: row.user_id,
    name: row.name,
    email: row.email,
    role: row.role,
  };
}

export function searchFlights({ origin, destination, date }) {
  const fields = {};
  const originCode = String(origin || '').trim().toUpperCase();
  const destinationCode = String(destination || '').trim().toUpperCase();
  if (!airportByCode(originCode)) fields.origin = 'Choose an origin from the airport list.';
  if (!airportByCode(destinationCode)) fields.destination = 'Choose a destination from the airport list.';
  if (originCode && originCode === destinationCode) {
    fields.destination = 'Origin and destination must be different.';
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date || '')) {
    fields.date = 'Choose a departure date.';
  } else if (date < todayISO()) {
    fields.date = 'Departure date cannot be in the past.';
  }
  if (Object.keys(fields).length) {
    throw new HttpError(400, 'Check the search details and try again.', fields);
  }

  const db = getDb();
  const flights = db
    .prepare(
      `SELECT * FROM flights
       WHERE active = 1 AND origin_code = ? AND destination_code = ?
       ORDER BY departure_time`,
    )
    .all(originCode, destinationCode);

  const ensure = db.prepare(
    `INSERT OR IGNORE INTO inventory (flight_id, travel_date, seats_remaining) VALUES (?, ?, ?)`,
  );
  for (const flight of flights) ensure.run(flight.flight_id, date, flight.capacity);

  const seats = db.prepare(
    `SELECT seats_remaining FROM inventory WHERE flight_id = ? AND travel_date = ?`,
  );
  return flights.map((flight) => toFlight(flight, seats.get(flight.flight_id, date).seats_remaining));
}

export function createBooking({ user, flightId, travelDate, passengers, payment }) {
  const people = validatePassengers(passengers);
  validateTravelDate(travelDate);
  validateCard(payment);

  const db = getDb();
  const flight = db.prepare('SELECT * FROM flights WHERE flight_id = ? AND active = 1').get(flightId);
  if (!flight) throw new HttpError(404, 'That flight is no longer available.');

  const quote = FareCalculator.quote(flight.base_fare, people.length);
  const adapter = new SimulatedPaymentAdapter();

  db.exec('BEGIN IMMEDIATE');
  try {
    db.prepare(
      `INSERT OR IGNORE INTO inventory (flight_id, travel_date, seats_remaining) VALUES (?, ?, ?)`,
    ).run(flight.flight_id, travelDate, flight.capacity);

    const hold = db
      .prepare(
        `UPDATE inventory
         SET seats_remaining = seats_remaining - ?
         WHERE flight_id = ? AND travel_date = ? AND seats_remaining >= ?`,
      )
      .run(people.length, flight.flight_id, travelDate, people.length);

    if (hold.changes !== 1) {
      throw new HttpError(409, 'This flight does not have enough seats for the party.');
    }

    const booking = db
      .prepare(
        `INSERT INTO bookings (
          pnr, user_id, flight_id, travel_date, status, passenger_count,
          base_fare, tax, total_fare, flight_number, airline,
          origin_code, destination_code, origin_city, destination_city,
          departure_time, arrival_time, duration_minutes
        ) VALUES (NULL, ?, ?, ?, 'pending', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        user.userId,
        flight.flight_id,
        travelDate,
        people.length,
        quote.baseFare,
        quote.tax,
        quote.totalFare,
        flight.flight_number,
        flight.airline,
        flight.origin_code,
        flight.destination_code,
        flight.origin_city,
        flight.destination_city,
        flight.departure_time,
        flight.arrival_time,
        flight.duration_minutes,
      );
    const bookingId = Number(booking.lastInsertRowid);
    const insertPassenger = db.prepare(
      `INSERT INTO passengers (booking_id, full_name, age, gender, contact) VALUES (?, ?, ?, ?, ?)`,
    );
    for (const person of people) {
      insertPassenger.run(bookingId, person.fullName, person.age, person.gender, person.contact);
    }

    const charge = adapter.charge({ cardNumber: payment.cardNumber, amount: quote.totalFare });
    if (!charge.approved) {
      db.prepare(
        `UPDATE inventory SET seats_remaining = seats_remaining + ?
         WHERE flight_id = ? AND travel_date = ?`,
      ).run(people.length, flight.flight_id, travelDate);
      db.prepare(`UPDATE bookings SET status = 'failed' WHERE booking_id = ?`).run(bookingId);
      db.prepare(
        `INSERT INTO payments (booking_id, amount, status, method, reference, card_last4)
         VALUES (?, ?, 'failed', 'simulated_card', NULL, ?)`,
      ).run(bookingId, quote.totalFare, charge.last4 || null);
    } else {
      const pnr = nextPnr(db);
      db.prepare(`UPDATE bookings SET status = 'confirmed', pnr = ? WHERE booking_id = ?`).run(pnr, bookingId);
      db.prepare(
        `INSERT INTO payments (booking_id, amount, status, method, reference, card_last4)
         VALUES (?, ?, 'success', 'simulated_card', ?, ?)`,
      ).run(bookingId, quote.totalFare, charge.reference, charge.last4);
    }

    db.exec('COMMIT');
    return getOwnedBooking(user, bookingId);
  } catch (error) {
    try {
      db.exec('ROLLBACK');
    } catch {
      /* transaction already closed */
    }
    throw error;
  }
}

export function listBookings(user) {
  const rows = getDb()
    .prepare(
      `SELECT * FROM bookings WHERE user_id = ? ORDER BY datetime(created_at) DESC, booking_id DESC`,
    )
    .all(user.userId);
  return rows.map((row) => toBooking(row, loadPassengers(row.booking_id), loadPayment(row.booking_id)));
}

export function getBookingByRef(user, ref) {
  const db = getDb();
  const booking = /^\d+$/.test(String(ref))
    ? db.prepare('SELECT * FROM bookings WHERE booking_id = ?').get(Number(ref))
    : db.prepare('SELECT * FROM bookings WHERE pnr = ?').get(String(ref).toUpperCase());
  if (!booking) throw new HttpError(404, 'Booking not found.');
  if (booking.user_id !== user.userId) {
    throw new HttpError(403, 'You cannot view this booking.');
  }
  return toBooking(booking, loadPassengers(booking.booking_id), loadPayment(booking.booking_id));
}

export function cancelBooking(user, bookingId) {
  const db = getDb();
  db.exec('BEGIN IMMEDIATE');
  try {
    const booking = db.prepare('SELECT * FROM bookings WHERE booking_id = ?').get(Number(bookingId));
    if (!booking || booking.user_id !== user.userId) {
      throw new HttpError(404, 'Booking not found.');
    }
    if (booking.status !== 'confirmed') {
      throw new HttpError(400, 'Only a confirmed booking can be cancelled.');
    }
    db.prepare(`UPDATE bookings SET status = 'cancelled' WHERE booking_id = ?`).run(booking.booking_id);
    db.prepare(
      `UPDATE inventory SET seats_remaining = MIN(
         (SELECT capacity FROM flights WHERE flight_id = inventory.flight_id),
         seats_remaining + ?
       ) WHERE flight_id = ? AND travel_date = ?`,
    ).run(booking.passenger_count, booking.flight_id, booking.travel_date);
    db.exec('COMMIT');
  } catch (error) {
    try {
      db.exec('ROLLBACK');
    } catch {
      /* transaction already closed */
    }
    throw error;
  }
  return getOwnedBooking(user, Number(bookingId));
}

export function saveFlight(input, flightId = null) {
  const flight = validateFlight(input);
  const db = getDb();
  if (flightId) {
    const existing = db.prepare('SELECT flight_id FROM flights WHERE flight_id = ?').get(flightId);
    if (!existing) throw new HttpError(404, 'Flight not found.');
    db.prepare(
      `UPDATE flights SET
        flight_number = ?, airline = ?, origin_code = ?, destination_code = ?,
        origin_city = ?, destination_city = ?, departure_time = ?, arrival_time = ?,
        duration_minutes = ?, base_fare = ?, capacity = ?, active = ?
       WHERE flight_id = ?`,
    ).run(
      flight.flightNumber,
      flight.airline,
      flight.originCode,
      flight.destinationCode,
      flight.originCity,
      flight.destinationCity,
      flight.departureTime,
      flight.arrivalTime,
      flight.duration,
      flight.baseFare,
      flight.capacity,
      flight.active ? 1 : 0,
      flightId,
    );
    return toFlight(db.prepare('SELECT * FROM flights WHERE flight_id = ?').get(flightId), null);
  }

  const created = db
    .prepare(
      `INSERT INTO flights (
        flight_number, airline, origin_code, destination_code, origin_city, destination_city,
        departure_time, arrival_time, duration_minutes, base_fare, capacity, active
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      flight.flightNumber,
      flight.airline,
      flight.originCode,
      flight.destinationCode,
      flight.originCity,
      flight.destinationCity,
      flight.departureTime,
      flight.arrivalTime,
      flight.duration,
      flight.baseFare,
      flight.capacity,
      flight.active ? 1 : 0,
    );
  return toFlight(db.prepare('SELECT * FROM flights WHERE flight_id = ?').get(Number(created.lastInsertRowid)), null);
}

export function listAllFlights() {
  return getDb()
    .prepare('SELECT * FROM flights ORDER BY origin_code, departure_time')
    .all()
    .map((flight) => toFlight(flight, null));
}

function getOwnedBooking(user, bookingId) {
  return getBookingByRef(user, String(bookingId));
}

function loadPassengers(bookingId) {
  return getDb()
    .prepare(
      `SELECT full_name, age, gender, contact FROM passengers WHERE booking_id = ? ORDER BY passenger_id`,
    )
    .all(bookingId)
    .map((row) => ({
      fullName: row.full_name,
      age: row.age,
      gender: row.gender,
      contact: row.contact,
    }));
}

function loadPayment(bookingId) {
  const row = getDb()
    .prepare(
      `SELECT status, amount, reference, card_last4, method FROM payments
       WHERE booking_id = ? ORDER BY payment_id DESC LIMIT 1`,
    )
    .get(bookingId);
  if (!row) return null;
  return {
    status: row.status,
    amount: row.amount,
    reference: row.reference,
    cardLast4: row.card_last4,
    method: row.method,
  };
}

function toFlight(flight, seatsRemaining) {
  return {
    flightId: flight.flight_id,
    flightNumber: flight.flight_number,
    airline: flight.airline,
    originCode: flight.origin_code,
    destinationCode: flight.destination_code,
    originCity: flight.origin_city,
    destinationCity: flight.destination_city,
    departureTime: flight.departure_time,
    arrivalTime: flight.arrival_time,
    durationMinutes: flight.duration_minutes,
    baseFare: flight.base_fare,
    capacity: flight.capacity,
    seatsRemaining,
    active: Boolean(flight.active),
  };
}

function toBooking(row, passengers, payment) {
  return {
    bookingId: row.booking_id,
    pnr: row.pnr,
    status: row.status,
    travelDate: row.travel_date,
    passengerCount: row.passenger_count,
    baseFare: row.base_fare,
    tax: row.tax,
    totalFare: row.total_fare,
    flightNumber: row.flight_number,
    airline: row.airline,
    originCode: row.origin_code,
    destinationCode: row.destination_code,
    originCity: row.origin_city,
    destinationCity: row.destination_city,
    departureTime: row.departure_time,
    arrivalTime: row.arrival_time,
    durationMinutes: row.duration_minutes,
    createdAt: row.created_at,
    passengers,
    payment,
  };
}

function validatePassengers(passengers) {
  if (!Array.isArray(passengers) || passengers.length < 1 || passengers.length > 6) {
    throw new HttpError(400, 'Add between 1 and 6 passengers.');
  }
  return passengers.map((person, index) => {
    const fullName = String(person?.fullName || '').trim();
    const age = Number(person?.age);
    const gender = String(person?.gender || '');
    const contact = String(person?.contact || '').replace(/\D/g, '');
    const fields = {};
    if (fullName.length < 2) fields.fullName = 'Enter the passenger name.';
    if (!Number.isInteger(age) || age < 1 || age > 120) fields.age = 'Enter a valid age.';
    if (!['Female', 'Male', 'Other'].includes(gender)) fields.gender = 'Choose a gender.';
    if (!/^[6-9]\d{9}$/.test(contact)) fields.contact = 'Enter a 10-digit mobile number.';
    if (Object.keys(fields).length) {
      throw new HttpError(400, `Check passenger ${index + 1}.`, { index, ...fields });
    }
    return { fullName, age, gender, contact };
  });
}

function validateTravelDate(date) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date || '') || date < todayISO()) {
    throw new HttpError(400, 'Departure date cannot be in the past.');
  }
}

function validateCard(payment) {
  const digits = String(payment?.cardNumber || '').replace(/\D/g, '');
  const name = String(payment?.cardName || '').trim();
  const expiry = String(payment?.expiry || '').trim();
  const cvv = String(payment?.cvv || '').trim();
  const fields = {};
  if (digits.length < 12 || digits.length > 19) fields.cardNumber = 'Enter a 12 to 19 digit card number.';
  if (name.length < 2) fields.cardName = 'Enter the name on the card.';
  if (!/^(0[1-9]|1[0-2])\/\d{2}$/.test(expiry)) fields.expiry = 'Use MM/YY.';
  else {
    const [month, year] = expiry.split('/').map(Number);
    const now = new Date();
    const expiryIndex = (2000 + year) * 12 + month;
    const currentIndex = now.getFullYear() * 12 + now.getMonth() + 1;
    if (expiryIndex < currentIndex) fields.expiry = 'This card is expired.';
  }
  if (!/^\d{3}$/.test(cvv)) fields.cvv = 'Enter a 3-digit CVV.';
  if (Object.keys(fields).length) throw new HttpError(400, 'Check the payment details.', fields);
}

function validateFlight(input) {
  const origin = airportByCode(String(input.originCode || ''));
  const destination = airportByCode(String(input.destinationCode || ''));
  const departureTime = String(input.departureTime || '');
  const arrivalTime = String(input.arrivalTime || '');
  const baseFare = Number(input.baseFare);
  const capacity = Number(input.capacity);
  const fields = {};
  if (!/^[A-Z0-9]{2,8}$/.test(String(input.flightNumber || '').toUpperCase())) {
    fields.flightNumber = 'Use 2 to 8 letters or digits.';
  }
  if (String(input.airline || '').trim().length < 2) fields.airline = 'Enter the airline name.';
  if (!origin) fields.originCode = 'Choose a valid origin.';
  if (!destination) fields.destinationCode = 'Choose a valid destination.';
  if (origin && destination && origin.code === destination.code) {
    fields.destinationCode = 'Origin and destination must be different.';
  }
  if (!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(departureTime)) fields.departureTime = 'Use HH:MM.';
  if (!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(arrivalTime)) fields.arrivalTime = 'Use HH:MM.';
  if (!Number.isFinite(baseFare) || baseFare <= 0) fields.baseFare = 'Enter a fare above zero.';
  if (!Number.isInteger(capacity) || capacity < 0 || capacity > 500) {
    fields.capacity = 'Capacity must be a whole number from 0 to 500.';
  }
  if (Object.keys(fields).length) throw new HttpError(400, 'Check the flight details.', fields);
  return {
    flightNumber: String(input.flightNumber).toUpperCase(),
    airline: String(input.airline).trim(),
    originCode: origin.code,
    destinationCode: destination.code,
    originCity: origin.city,
    destinationCity: destination.city,
    departureTime,
    arrivalTime,
    duration: durationMinutes(departureTime, arrivalTime),
    baseFare: roundMoney(baseFare),
    capacity,
    active: input.active !== false && input.active !== 0 && input.active !== 'false',
  };
}

function nextPnr(db) {
  for (let attempt = 0; attempt < 8; attempt += 1) {
    let pnr = '';
    for (let i = 0; i < 6; i += 1) pnr += PNR_ALPHABET[randomInt(PNR_ALPHABET.length)];
    const taken = db.prepare('SELECT 1 FROM bookings WHERE pnr = ?').get(pnr);
    if (!taken) return pnr;
  }
  throw new HttpError(500, 'Could not assign a booking reference. Please try again.');
}

function roundMoney(value) {
  return Math.round(value * 100) / 100;
}
