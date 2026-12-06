import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../api.js';
import { saveDraft } from '../draft.js';
import { todayISO } from '../format.js';
import Field from '../components/Field.jsx';
import FlightVisual from '../components/FlightVisual.jsx';

export default function SearchPage() {
  const navigate = useNavigate();
  const [airports, setAirports] = useState([]);
  const [form, setForm] = useState({
    origin: 'VGA',
    destination: 'HYD',
    date: todayISO(),
    passengers: '1',
  });
  const [fields, setFields] = useState({});
  const [error, setError] = useState('');

  useEffect(() => {
    api('/api/meta').then((data) => setAirports(data.airports)).catch(() => setError('Airport list could not be loaded.'));
  }, []);

  function update(event) {
    setForm((current) => ({ ...current, [event.target.name]: event.target.value }));
  }

  function swap() {
    setForm((current) => ({ ...current, origin: current.destination, destination: current.origin }));
  }

  async function submit(event) {
    event.preventDefault();
    setError('');
    setFields({});
    try {
      await api(`/api/flights/search?origin=${form.origin}&destination=${form.destination}&date=${form.date}`);
      saveDraft({
        search: {
          origin: form.origin,
          destination: form.destination,
          date: form.date,
          passengers: Number(form.passengers),
        },
      });
      const query = new URLSearchParams(form);
      navigate(`/results?${query.toString()}`);
    } catch (err) {
      setError(err.message);
      setFields(err.fields || {});
    }
  }

  return (
    <section className="hero hero-premium">
      <div className="hero-copy">
        <p className="eyebrow">Domestic schedules · India</p>
        <h1>A smoother way to take off.</h1>
        <p className="lede">
          Compare live seat availability, choose the right departure, and receive a secure PNR once your booking is confirmed.
        </p>
        <div className="hero-trust" aria-label="Booking service benefits">
          <span>Seat-aware results</span><span>Instant PNR</span><span>Simple cancellations</span>
        </div>
      </div>
      <div className="hero-stage">
        <FlightVisual />
      </div>
      <form className="card search-card search-card-premium" onSubmit={submit}>
        <div className="search-card-heading"><span>Plan a journey</span><small>Search available schedules</small></div>
        {error ? <p className="banner">{error}</p> : null}
        <div className="journey-fields">
        <div className="route-row">
          <Field label="From" error={fields.origin}>
            <select name="origin" value={form.origin} onChange={update}>
              {airports.map((airport) => (
                <option key={airport.code} value={airport.code}>{airport.city} ({airport.code})</option>
              ))}
            </select>
          </Field>
          <button type="button" className="swap" onClick={swap} aria-label="Swap origin and destination">⇄</button>
          <Field label="To" error={fields.destination}>
            <select name="destination" value={form.destination} onChange={update}>
              {airports.map((airport) => (
                <option key={airport.code} value={airport.code}>{airport.city} ({airport.code})</option>
              ))}
            </select>
          </Field>
        </div>
        <div className="route-row">
          <Field label="Departure" error={fields.date}>
            <input type="date" name="date" min={todayISO()} value={form.date} onChange={update} />
          </Field>
          <Field label="Passengers">
            <select name="passengers" value={form.passengers} onChange={update}>
              {[1, 2, 3, 4, 5, 6].map((count) => (
                <option key={count} value={count}>{count}</option>
              ))}
            </select>
          </Field>
        </div>
        <button className="primary" type="submit">Search flights</button>
        </div>
      </form>
    </section>
  );
}
