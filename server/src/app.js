import express from 'express';
import path from 'node:path';
import { existsSync } from 'node:fs';
import { listAirports } from './db.js';
import {
  clearSessionCookie,
  cookieValue,
  hashPassword,
  readSession,
  setSessionCookie,
  signSession,
  verifyPassword,
} from './auth.js';
import {
  HttpError,
  cancelBooking,
  createBooking,
  getBookingByRef,
  listAllFlights,
  listBookings,
  publicUser,
  saveFlight,
  searchFlights,
} from './booking.js';
import { getDb } from './db.js';

function wrap(handler) {
  return (req, res, next) => Promise.resolve(handler(req, res, next)).catch(next);
}

function currentUser(req) {
  const payload = readSession(cookieValue(req, 'atb_session'));
  if (!payload) return null;
  const row = getDb()
    .prepare('SELECT user_id, name, email, role FROM users WHERE user_id = ?')
    .get(payload.uid);
  return publicUser(row);
}

function requireUser(req, res, next) {
  const user = currentUser(req);
  if (!user) {
    next(new HttpError(401, 'Sign in to continue.'));
    return;
  }
  req.user = user;
  next();
}

function requireAdmin(req, res, next) {
  requireUser(req, res, (error) => {
    if (error) {
      next(error);
      return;
    }
    if (req.user.role !== 'administrator') {
      next(new HttpError(403, 'Administrator access is required.'));
      return;
    }
    next();
  });
}

export function createApp() {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '200kb', strict: true }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  app.get('/api/meta', (_req, res) => {
    res.json({ airports: listAirports() });
  });

  app.get('/api/auth/me', (req, res) => {
    res.json({ user: currentUser(req) });
  });

  app.post(
    '/api/auth/register',
    wrap(async (req, res) => {
      const name = String(req.body?.name || '').trim();
      const email = String(req.body?.email || '').trim().toLowerCase();
      const password = String(req.body?.password || '');
      const fields = {};
      if (name.length < 2) fields.name = 'Enter your name.';
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) fields.email = 'Enter a valid email address.';
      if (password.length < 8) fields.password = 'Use at least 8 characters.';
      if (Object.keys(fields).length) throw new HttpError(400, 'Check the registration details.', fields);

      const db = getDb();
      const existing = db.prepare('SELECT user_id FROM users WHERE email = ?').get(email);
      if (existing) {
        throw new HttpError(409, 'An account with this email already exists. Please sign in.');
      }
      const created = db
        .prepare('INSERT INTO users (name, email, password_hash, role) VALUES (?, ?, ?, ?)')
        .run(name, email, hashPassword(password), 'passenger');
      const user = publicUser(
        db.prepare('SELECT user_id, name, email, role FROM users WHERE user_id = ?').get(Number(created.lastInsertRowid)),
      );
      setSessionCookie(res, signSession(user.userId));
      res.status(201).json({ user });
    }),
  );

  app.post(
    '/api/auth/login',
    wrap(async (req, res) => {
      const email = String(req.body?.email || '').trim().toLowerCase();
      const password = String(req.body?.password || '');
      const row = getDb()
        .prepare('SELECT user_id, name, email, role, password_hash FROM users WHERE email = ?')
        .get(email);
      if (!row || !verifyPassword(password, row.password_hash)) {
        throw new HttpError(401, 'Email or password is incorrect.');
      }
      const user = publicUser(row);
      setSessionCookie(res, signSession(user.userId));
      res.json({ user });
    }),
  );

  app.post('/api/auth/logout', (_req, res) => {
    clearSessionCookie(res);
    res.json({ ok: true });
  });

  app.get(
    '/api/flights/search',
    wrap(async (req, res) => {
      const flights = searchFlights({
        origin: req.query.origin,
        destination: req.query.destination,
        date: req.query.date,
      });
      res.json({ flights });
    }),
  );

  app.get('/api/bookings', requireUser, wrap(async (req, res) => {
    res.json({ bookings: listBookings(req.user) });
  }));

  app.post('/api/bookings', requireUser, wrap(async (req, res) => {
    const booking = createBooking({
      user: req.user,
      flightId: Number(req.body?.flightId),
      travelDate: req.body?.travelDate,
      passengers: req.body?.passengers,
      payment: req.body?.payment,
    });
    res.status(201).json({ booking });
  }));

  app.get('/api/bookings/:ref', requireUser, wrap(async (req, res) => {
    res.json({ booking: getBookingByRef(req.user, req.params.ref) });
  }));

  app.post('/api/bookings/:id/cancel', requireUser, wrap(async (req, res) => {
    res.json({ booking: cancelBooking(req.user, req.params.id) });
  }));

  app.get('/api/admin/flights', requireAdmin, wrap(async (req, res) => {
    res.json({ flights: listAllFlights() });
  }));

  app.post('/api/admin/flights', requireAdmin, wrap(async (req, res) => {
    res.status(201).json({ flight: saveFlight(req.body) });
  }));

  app.put('/api/admin/flights/:id', requireAdmin, wrap(async (req, res) => {
    res.json({ flight: saveFlight(req.body, Number(req.params.id)) });
  }));

  const dist = path.resolve(import.meta.dirname, '../../client/dist');
  if (existsSync(dist)) {
    app.use(express.static(dist));
    app.get(/^(?!\/api).*/, (_req, res) => {
      res.sendFile(path.join(dist, 'index.html'));
    });
  }

  app.use((error, _req, res, _next) => {
    if (error instanceof HttpError) {
      res.status(error.status).json({ message: error.message, fields: error.fields });
      return;
    }
    if (error?.type === 'entity.parse.failed') {
      res.status(400).json({ message: 'Request could not be read.' });
      return;
    }
    console.error(error);
    res.status(500).json({ message: 'Something went wrong. Please try again.' });
  });

  return app;
}
