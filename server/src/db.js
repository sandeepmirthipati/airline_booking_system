import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { hashPassword } from './auth.js';

const AIRPORTS = [
  { code: 'VGA', city: 'Visakhapatnam' },
  { code: 'HYD', city: 'Hyderabad' },
  { code: 'BLR', city: 'Bengaluru' },
  { code: 'MAA', city: 'Chennai' },
  { code: 'DEL', city: 'Delhi' },
  { code: 'BOM', city: 'Mumbai' },
  { code: 'CCU', city: 'Kolkata' },
  { code: 'GOI', city: 'Goa' },
];

const FLIGHTS = [
  ['AR101', 'Aarohi Air', 'VGA', 'HYD', '06:40', '07:55', 3200, 48],
  ['AR118', 'Aarohi Air', 'VGA', 'HYD', '18:10', '19:25', 4100, 12],
  ['AR204', 'Bay Air', 'VGA', 'BLR', '09:15', '11:05', 5400, 36],
  ['AR190', 'Aarohi Air', 'HYD', 'VGA', '20:15', '21:30', 3000, 40],
  ['AR310', 'Bay Air', 'HYD', 'DEL', '14:00', '16:30', 6800, 60],
  ['AR077', 'Aarohi Air', 'VGA', 'MAA', '11:20', '12:50', 4500, 0],
  ['AR501', 'Bay Air', 'BLR', 'BOM', '07:00', '08:45', 3900, 28],
  ['AR220', 'Aarohi Air', 'DEL', 'CCU', '16:40', '19:05', 5200, 44],
];

const SCHEMA = `
PRAGMA foreign_keys = ON;
PRAGMA journal_mode = WAL;
PRAGMA busy_timeout = 5000;

CREATE TABLE IF NOT EXISTS users (
  user_id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('passenger', 'administrator')),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS flights (
  flight_id INTEGER PRIMARY KEY AUTOINCREMENT,
  flight_number TEXT NOT NULL,
  airline TEXT NOT NULL,
  origin_code TEXT NOT NULL,
  destination_code TEXT NOT NULL,
  origin_city TEXT NOT NULL,
  destination_city TEXT NOT NULL,
  departure_time TEXT NOT NULL,
  arrival_time TEXT NOT NULL,
  duration_minutes INTEGER NOT NULL,
  base_fare REAL NOT NULL,
  capacity INTEGER NOT NULL,
  active INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS inventory (
  flight_id INTEGER NOT NULL,
  travel_date TEXT NOT NULL,
  seats_remaining INTEGER NOT NULL,
  PRIMARY KEY (flight_id, travel_date),
  FOREIGN KEY (flight_id) REFERENCES flights(flight_id)
);

CREATE TABLE IF NOT EXISTS bookings (
  booking_id INTEGER PRIMARY KEY AUTOINCREMENT,
  pnr TEXT UNIQUE,
  user_id INTEGER NOT NULL,
  flight_id INTEGER NOT NULL,
  travel_date TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('pending', 'confirmed', 'failed', 'cancelled')),
  passenger_count INTEGER NOT NULL,
  base_fare REAL NOT NULL,
  tax REAL NOT NULL,
  total_fare REAL NOT NULL,
  flight_number TEXT NOT NULL,
  airline TEXT NOT NULL,
  origin_code TEXT NOT NULL,
  destination_code TEXT NOT NULL,
  origin_city TEXT NOT NULL,
  destination_city TEXT NOT NULL,
  departure_time TEXT NOT NULL,
  arrival_time TEXT NOT NULL,
  duration_minutes INTEGER NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (user_id) REFERENCES users(user_id),
  FOREIGN KEY (flight_id) REFERENCES flights(flight_id)
);

CREATE TABLE IF NOT EXISTS passengers (
  passenger_id INTEGER PRIMARY KEY AUTOINCREMENT,
  booking_id INTEGER NOT NULL,
  full_name TEXT NOT NULL,
  age INTEGER NOT NULL,
  gender TEXT NOT NULL,
  contact TEXT NOT NULL,
  FOREIGN KEY (booking_id) REFERENCES bookings(booking_id)
);

CREATE TABLE IF NOT EXISTS payments (
  payment_id INTEGER PRIMARY KEY AUTOINCREMENT,
  booking_id INTEGER NOT NULL,
  amount REAL NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('success', 'failed')),
  method TEXT NOT NULL,
  reference TEXT,
  card_last4 TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (booking_id) REFERENCES bookings(booking_id)
);
`;

let database;

export function airportByCode(code) {
  return AIRPORTS.find((airport) => airport.code === code.toUpperCase()) || null;
}

export function listAirports() {
  return AIRPORTS;
}

export function durationMinutes(departure, arrival) {
  const [dh, dm] = departure.split(':').map(Number);
  const [ah, am] = arrival.split(':').map(Number);
  let minutes = ah * 60 + am - (dh * 60 + dm);
  if (minutes <= 0) minutes += 24 * 60;
  return minutes;
}

export function getDb() {
  if (database) return database;
  const file = process.env.DB_PATH || path.join(process.cwd(), 'data', 'airline.sqlite');
  if (file !== ':memory:') mkdirSync(path.dirname(file), { recursive: true });
  database = new DatabaseSync(file);
  database.exec(SCHEMA);
  seed(database);
  return database;
}

function seed(db) {
  const flightCount = db.prepare('SELECT COUNT(*) AS count FROM flights').get().count;
  if (flightCount === 0) {
    const insert = db.prepare(`
      INSERT INTO flights (
        flight_number, airline, origin_code, destination_code, origin_city, destination_city,
        departure_time, arrival_time, duration_minutes, base_fare, capacity, active
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)
    `);
    for (const row of FLIGHTS) {
      const [number, airline, origin, destination, departure, arrival, fare, capacity] = row;
      const from = airportByCode(origin);
      const to = airportByCode(destination);
      insert.run(
        number,
        airline,
        origin,
        destination,
        from.city,
        to.city,
        departure,
        arrival,
        durationMinutes(departure, arrival),
        fare,
        capacity,
      );
    }
  }

  const userCount = db.prepare('SELECT COUNT(*) AS count FROM users').get().count;
  if (userCount === 0) {
    const insertUser = db.prepare(
      'INSERT INTO users (name, email, password_hash, role) VALUES (?, ?, ?, ?)',
    );
    insertUser.run('M. Sandeep', 'sandeep@lendi.ac.in', hashPassword('Sandeep@123'), 'passenger');
    insertUser.run('Desk Admin', 'admin@lendi.ac.in', hashPassword('Admin@123'), 'administrator');
  }
}

export function closeDb() {
  database?.close();
  database = undefined;
}
