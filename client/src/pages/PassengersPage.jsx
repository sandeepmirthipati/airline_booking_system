import { useMemo, useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { loadDraft, saveDraft } from '../draft.js';
import { useAuth } from '../auth.jsx';
import Field from '../components/Field.jsx';

const EMPTY = { fullName: '', age: '', gender: 'Male', contact: '' };

export default function PassengersPage() {
  const draft = loadDraft();
  const { user } = useAuth();
  const navigate = useNavigate();
  const count = draft.search?.passengers || 1;
  const initial = useMemo(() => {
    const saved = draft.passengers || [];
    return Array.from({ length: count }, (_, index) => ({
      ...EMPTY,
      fullName: index === 0 ? user?.name || '' : '',
      ...saved[index],
    }));
  }, [count, user, draft.passengers]);
  const [people, setPeople] = useState(initial);
  const [error, setError] = useState('');

  if (!draft.flight) return <Navigate to="/" replace />;

  function update(index, event) {
    const { name, value } = event.target;
    setPeople((current) => current.map((person, i) => (i === index ? { ...person, [name]: value } : person)));
  }

  function submit(event) {
    event.preventDefault();
    const fields = people.map(validatePerson);
    if (fields.some((item) => Object.keys(item).length)) {
      setError('Name, age, gender and a 10-digit mobile number are required for each passenger.');
      setPeople((current) => current.map((person, index) => ({ ...person, errors: fields[index] })));
      return;
    }
    saveDraft({
      passengers: people.map(({ fullName, age, gender, contact }) => ({
        fullName: fullName.trim(),
        age: Number(age),
        gender,
        contact: contact.replace(/\D/g, ''),
      })),
    });
    navigate('/payment');
  }

  return (
    <section>
      <div className="section-head">
        <div>
          <p className="eyebrow">{draft.flight.flightNumber}</p>
          <h1>Passenger details</h1>
        </div>
      </div>
      <form className="stack" onSubmit={submit}>
        {error ? <p className="banner">{error}</p> : null}
        {people.map((person, index) => (
          <fieldset className="card" key={index}>
            <legend>Passenger {index + 1}</legend>
            <div className="grid-2">
              <Field label="Full name" error={person.errors?.fullName}>
                <input name="fullName" value={person.fullName} onChange={(event) => update(index, event)} />
              </Field>
              <Field label="Age" error={person.errors?.age}>
                <input name="age" inputMode="numeric" value={person.age} onChange={(event) => update(index, event)} />
              </Field>
              <Field label="Gender" error={person.errors?.gender}>
                <select name="gender" value={person.gender} onChange={(event) => update(index, event)}>
                  <option>Female</option>
                  <option>Male</option>
                  <option>Other</option>
                </select>
              </Field>
              <Field label="Mobile" error={person.errors?.contact}>
                <input name="contact" inputMode="tel" value={person.contact} onChange={(event) => update(index, event)} />
              </Field>
            </div>
          </fieldset>
        ))}
        <button className="primary" type="submit">Continue to payment</button>
      </form>
    </section>
  );
}

function validatePerson(person) {
  const errors = {};
  if (person.fullName.trim().length < 2) errors.fullName = 'Enter the passenger name.';
  const age = Number(person.age);
  if (!Number.isInteger(age) || age < 1 || age > 120) errors.age = 'Enter a valid age.';
  if (!['Female', 'Male', 'Other'].includes(person.gender)) errors.gender = 'Choose a gender.';
  if (!/^[6-9]\d{9}$/.test(person.contact.replace(/\D/g, ''))) errors.contact = 'Enter a 10-digit mobile number.';
  return errors;
}
