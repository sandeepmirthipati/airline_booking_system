import { useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { api } from '../api.js';
import { clearDraft, loadDraft } from '../draft.js';
import { formatDate, formatDuration, inr, quoteFare } from '../format.js';
import Field from '../components/Field.jsx';

export default function PaymentPage() {
  const draft = loadDraft();
  const navigate = useNavigate();
  const [card, setCard] = useState({ cardName: draft.passengers?.[0]?.fullName || '', cardNumber: '', expiry: '', cvv: '' });
  const [error, setError] = useState('');
  const [fields, setFields] = useState({});
  const [busy, setBusy] = useState(false);

  if (!draft.flight || !draft.passengers?.length) return <Navigate to="/" replace />;

  const fare = quoteFare(draft.flight.baseFare, draft.passengers.length);

  function update(event) {
    const { name, value } = event.target;
    if (name === 'cardNumber') {
      const digits = value.replace(/\D/g, '').slice(0, 19);
      setCard((current) => ({ ...current, cardNumber: digits.replace(/(\d{4})(?=\d)/g, '$1 ').trim() }));
      return;
    }
    if (name === 'expiry') {
      const digits = value.replace(/\D/g, '').slice(0, 4);
      const formatted = digits.length > 2 ? `${digits.slice(0, 2)}/${digits.slice(2)}` : digits;
      setCard((current) => ({ ...current, expiry: formatted }));
      return;
    }
    setCard((current) => ({ ...current, [name]: value }));
  }

  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setError('');
    setFields({});
    try {
      const data = await api('/api/bookings', {
        method: 'POST',
        body: {
          flightId: draft.flight.flightId,
          travelDate: draft.search.date,
          passengers: draft.passengers,
          payment: { ...card, cardNumber: card.cardNumber.replace(/\s/g, '') },
        },
      });
      clearDraft();
      navigate(`/confirmation/${data.booking.bookingId}`);
    } catch (err) {
      setError(err.message);
      setFields(err.fields || {});
    } finally {
      setBusy(false);
    }
  }

  const flight = draft.flight;
  return (
    <section className="pay-layout">
      <form className="card form" onSubmit={submit}>
        <p className="eyebrow">Simulated card</p>
        <h1>Payment</h1>
        <p className="hint">Use any 12–19 digit card. A number starting with 0000 is declined and the seat hold is released.</p>
        {error ? <p className="banner">{error}</p> : null}
        <Field label="Name on card" error={fields.cardName}>
          <input name="cardName" value={card.cardName} onChange={update} autoComplete="cc-name" />
        </Field>
        <Field label="Card number" error={fields.cardNumber}>
          <input name="cardNumber" inputMode="numeric" value={card.cardNumber} onChange={update} autoComplete="cc-number" placeholder="4242 4242 4242 4242" />
        </Field>
        <div className="grid-2">
          <Field label="Expiry" error={fields.expiry}>
            <input name="expiry" inputMode="numeric" value={card.expiry} onChange={update} placeholder="MM/YY" autoComplete="cc-exp" />
          </Field>
          <Field label="CVV" error={fields.cvv}>
            <input name="cvv" inputMode="numeric" value={card.cvv} onChange={update} autoComplete="cc-csc" maxLength={3} />
          </Field>
        </div>
        <button className="primary" type="submit" disabled={busy}>{busy ? 'Processing…' : `Pay ${inr(fare.total)}`}</button>
      </form>
      <aside className="card summary">
        <p className="eyebrow">{flight.airline}</p>
        <h2>{flight.originCode} → {flight.destinationCode}</h2>
        <p>{formatDate(draft.search.date)} · {flight.departureTime}–{flight.arrivalTime} · {formatDuration(flight.durationMinutes)}</p>
        <ul>
          {draft.passengers.map((person) => (
            <li key={person.fullName + person.contact}>{person.fullName}</li>
          ))}
        </ul>
        <dl>
          <div><dt>Base fare</dt><dd>{inr(fare.base)}</dd></div>
          <div><dt>Taxes (5%)</dt><dd>{inr(fare.tax)}</dd></div>
          <div className="total"><dt>Total</dt><dd>{inr(fare.total)}</dd></div>
        </dl>
      </aside>
    </section>
  );
}
