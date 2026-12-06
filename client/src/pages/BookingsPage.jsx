import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api.js';
import { formatDate, inr } from '../format.js';
import Field from '../components/Field.jsx';

export default function BookingsPage() {
  const [bookings, setBookings] = useState([]);
  const [pnr, setPnr] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  async function load() {
    const data = await api('/api/bookings');
    setBookings(data.bookings);
  }

  useEffect(() => {
    load().catch((err) => setError(err.message));
  }, []);

  async function lookup(event) {
    event.preventDefault();
    setMessage('');
    try {
      const data = await api(`/api/bookings/${pnr.trim().toUpperCase()}`);
      setMessage(`PNR ${data.booking.pnr || data.booking.bookingId} is ${data.booking.status}.`);
    } catch (err) {
      setMessage(err.message);
    }
  }

  async function cancel(bookingId) {
    setError('');
    try {
      await api(`/api/bookings/${bookingId}/cancel`, { method: 'POST' });
      await load();
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <section>
      <div className="section-head">
        <div>
          <p className="eyebrow">Your reservations</p>
          <h1>Bookings</h1>
        </div>
      </div>
      <form className="card lookup" onSubmit={lookup}>
        <Field label="Find a PNR">
          <input value={pnr} onChange={(event) => setPnr(event.target.value)} placeholder="6-character reference" />
        </Field>
        <button type="submit">Look up</button>
      </form>
      {message ? <p className="banner">{message}</p> : null}
      {error ? <p className="banner">{error}</p> : null}
      {bookings.length === 0 ? <p className="muted">No bookings yet.</p> : null}
      <div className="flight-list">
        {bookings.map((booking) => (
          <article className="flight" key={booking.bookingId}>
            <div>
              <p className="airline">{booking.pnr || 'No PNR'} · {booking.status}</p>
              <h2>{booking.originCode} → {booking.destinationCode}</h2>
              <p className="cities">{formatDate(booking.travelDate)} · {booking.flightNumber} · {booking.departureTime}</p>
            </div>
            <div className="fare-col">
              <strong>{inr(booking.totalFare)}</strong>
              <Link to={`/confirmation/${booking.bookingId}`}>View ticket</Link>
              {booking.status === 'confirmed' ? (
                <button type="button" onClick={() => cancel(booking.bookingId)}>Cancel</button>
              ) : null}
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}
