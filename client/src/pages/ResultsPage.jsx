import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { api } from '../api.js';
import { saveDraft } from '../draft.js';
import { useAuth } from '../auth.jsx';
import { formatDate, formatDuration, inr } from '../format.js';

export default function ResultsPage() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const [flights, setFlights] = useState([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const origin = params.get('origin') || '';
  const destination = params.get('destination') || '';
  const date = params.get('date') || '';
  const passengers = Number(params.get('passengers') || 1);

  useEffect(() => {
    setLoading(true);
    api(`/api/flights/search?origin=${origin}&destination=${destination}&date=${date}`)
      .then((data) => setFlights(data.flights))
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }, [origin, destination, date]);

  function choose(flight) {
    saveDraft({
      search: { origin, destination, date, passengers },
      flight,
    });
    if (!user) {
      navigate('/login?next=/passengers');
      return;
    }
    navigate('/passengers');
  }

  return (
    <section>
      <div className="section-head">
        <div>
          <p className="eyebrow">{formatDate(date)}</p>
          <h1>{origin} to {destination}</h1>
        </div>
        <Link to="/" className="text-link">Change search</Link>
      </div>
      {error ? <p className="banner">{error}</p> : null}
      {loading ? <p className="muted">Looking up schedules…</p> : null}
      {!loading && !error && flights.length === 0 ? (
        <div className="card empty">
          <h2>No flights match this route and date.</h2>
          <p>Try another city pair. Visakhapatnam to Hyderabad has sample departures.</p>
        </div>
      ) : null}
      <div className="flight-list">
        {flights.map((flight) => {
          const soldOut = flight.seatsRemaining < passengers;
          return (
            <article className="flight" key={flight.flightId}>
              <div>
                <p className="airline">{flight.airline} · {flight.flightNumber}</p>
                <div className="times">
                  <strong>{flight.departureTime}</strong>
                  <span>{formatDuration(flight.durationMinutes)}</span>
                  <strong>{flight.arrivalTime}</strong>
                </div>
                <p className="cities">{flight.originCity} → {flight.destinationCity}</p>
              </div>
              <div className="fare-col">
                <strong>{inr(flight.baseFare)}</strong>
                <span>{flight.seatsRemaining} seats left</span>
                <button type="button" disabled={soldOut} onClick={() => choose(flight)}>
                  {soldOut ? 'Sold out' : 'Select'}
                </button>
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}
