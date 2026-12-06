import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { formatDuration, inr } from '../format.js';
import Field from '../components/Field.jsx';

const BLANK = {
  flightNumber: '',
  airline: 'Aarohi Air',
  originCode: 'VGA',
  destinationCode: 'HYD',
  departureTime: '09:00',
  arrivalTime: '10:20',
  baseFare: '3500',
  capacity: '40',
  active: true,
};

export default function AdminPage() {
  const [airports, setAirports] = useState([]);
  const [flights, setFlights] = useState([]);
  const [form, setForm] = useState(BLANK);
  const [editing, setEditing] = useState(null);
  const [error, setError] = useState('');
  const [fields, setFields] = useState({});

  async function load() {
    const [meta, data] = await Promise.all([api('/api/meta'), api('/api/admin/flights')]);
    setAirports(meta.airports);
    setFlights(data.flights);
  }

  useEffect(() => {
    load().catch((err) => setError(err.message));
  }, []);

  function update(event) {
    const { name, value, type, checked } = event.target;
    setForm((current) => ({ ...current, [name]: type === 'checkbox' ? checked : value }));
  }

  function edit(flight) {
    setEditing(flight.flightId);
    setForm({
      flightNumber: flight.flightNumber,
      airline: flight.airline,
      originCode: flight.originCode,
      destinationCode: flight.destinationCode,
      departureTime: flight.departureTime,
      arrivalTime: flight.arrivalTime,
      baseFare: String(flight.baseFare),
      capacity: String(flight.capacity),
      active: flight.active,
    });
  }

  async function submit(event) {
    event.preventDefault();
    setError('');
    setFields({});
    const body = {
      ...form,
      baseFare: Number(form.baseFare),
      capacity: Number(form.capacity),
    };
    try {
      if (editing) await api(`/api/admin/flights/${editing}`, { method: 'PUT', body });
      else await api('/api/admin/flights', { method: 'POST', body });
      setForm(BLANK);
      setEditing(null);
      await load();
    } catch (err) {
      setError(err.message);
      setFields(err.fields || {});
    }
  }

  return (
    <section>
      <div className="section-head">
        <div>
          <p className="eyebrow">Administrator</p>
          <h1>Flight schedules</h1>
        </div>
      </div>
      <form className="card form" onSubmit={submit}>
        {error ? <p className="banner">{error}</p> : null}
        <div className="grid-3">
          <Field label="Flight number" error={fields.flightNumber}>
            <input name="flightNumber" value={form.flightNumber} onChange={update} />
          </Field>
          <Field label="Airline" error={fields.airline}>
            <input name="airline" value={form.airline} onChange={update} />
          </Field>
          <Field label="Base fare (₹)" error={fields.baseFare}>
            <input name="baseFare" value={form.baseFare} onChange={update} />
          </Field>
          <Field label="Origin" error={fields.originCode}>
            <select name="originCode" value={form.originCode} onChange={update}>
              {airports.map((airport) => <option key={airport.code} value={airport.code}>{airport.code}</option>)}
            </select>
          </Field>
          <Field label="Destination" error={fields.destinationCode}>
            <select name="destinationCode" value={form.destinationCode} onChange={update}>
              {airports.map((airport) => <option key={airport.code} value={airport.code}>{airport.code}</option>)}
            </select>
          </Field>
          <Field label="Daily seats" error={fields.capacity}>
            <input name="capacity" value={form.capacity} onChange={update} />
          </Field>
          <Field label="Departs" error={fields.departureTime}>
            <input name="departureTime" value={form.departureTime} onChange={update} placeholder="HH:MM" />
          </Field>
          <Field label="Arrives" error={fields.arrivalTime}>
            <input name="arrivalTime" value={form.arrivalTime} onChange={update} placeholder="HH:MM" />
          </Field>
          <label className="check">
            <input type="checkbox" name="active" checked={form.active} onChange={update} />
            Active for search
          </label>
        </div>
        <div className="row-actions">
          <button className="primary" type="submit">{editing ? 'Save flight' : 'Add flight'}</button>
          {editing ? <button type="button" onClick={() => { setEditing(null); setForm(BLANK); }}>Cancel edit</button> : null}
        </div>
      </form>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Flight</th>
              <th>Route</th>
              <th>Time</th>
              <th>Fare</th>
              <th>Seats</th>
              <th>Status</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {flights.map((flight) => (
              <tr key={flight.flightId}>
                <td>{flight.flightNumber}<small>{flight.airline}</small></td>
                <td>{flight.originCode} → {flight.destinationCode}</td>
                <td>{flight.departureTime}–{flight.arrivalTime}<small>{formatDuration(flight.durationMinutes)}</small></td>
                <td>{inr(flight.baseFare)}</td>
                <td>{flight.capacity}</td>
                <td>{flight.active ? 'Active' : 'Inactive'}</td>
                <td><button type="button" onClick={() => edit(flight)}>Edit</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
