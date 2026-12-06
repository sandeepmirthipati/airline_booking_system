import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api } from '../api.js';
import { formatDate, formatDuration, inr } from '../format.js';

export default function TicketPage() {
  const { bookingId } = useParams();
  const [booking, setBooking] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    api(`/api/bookings/${bookingId}`)
      .then((data) => setBooking(data.booking))
      .catch((err) => setError(err.message));
  }, [bookingId]);

  if (error) return <p className="banner">{error}</p>;
  if (!booking) return <p className="muted">Loading ticket…</p>;

  const confirmed = booking.status === 'confirmed';
  return (
    <section className="ticket-wrap">
      <div className={`ticket ${booking.status}`}>
        <header>
          <div>
            <p className="eyebrow">{booking.airline}</p>
            <h1>{confirmed ? 'Booking confirmed' : statusTitle(booking.status)}</h1>
          </div>
          <div className="pnr">
            <span>PNR</span>
            <strong>{booking.pnr || '—'}</strong>
          </div>
        </header>
        <div className="ticket-route">
          <div>
            <strong>{booking.departureTime}</strong>
            <span>{booking.originCity}</span>
            <b>{booking.originCode}</b>
          </div>
          <span>{formatDuration(booking.durationMinutes)}</span>
          <div>
            <strong>{booking.arrivalTime}</strong>
            <span>{booking.destinationCity}</span>
            <b>{booking.destinationCode}</b>
          </div>
        </div>
        <p className="when">{formatDate(booking.travelDate)} · {booking.flightNumber}</p>
        <ul className="people">
          {booking.passengers.map((person) => (
            <li key={person.contact}>
              <span>{person.fullName}</span>
              <span>{person.age} · {person.gender}</span>
            </li>
          ))}
        </ul>
        <dl>
          <div><dt>Status</dt><dd className="status">{booking.status.replace('_', ' ')}</dd></div>
          <div><dt>Total</dt><dd>{inr(booking.totalFare)}</dd></div>
          <div><dt>Payment</dt><dd>{booking.payment?.status || '—'}{booking.payment?.reference ? ` · ${booking.payment.reference}` : ''}</dd></div>
        </dl>
        {booking.status === 'failed' ? (
          <p className="hint">The payment was declined, so no PNR was issued and the seats were released.</p>
        ) : null}
      </div>
      <div className="ticket-actions">
        {confirmed ? <button type="button" className="primary" onClick={() => window.print()}>Print e-ticket</button> : null}
        <Link to="/bookings" className="text-link">My bookings</Link>
      </div>
    </section>
  );
}

function statusTitle(status) {
  if (status === 'failed') return 'Payment declined';
  if (status === 'cancelled') return 'Booking cancelled';
  return 'Booking pending';
}
