import { useState } from 'react';
import { Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import Field from '../components/Field.jsx';

export default function AuthPage() {
  const [params] = useSearchParams();
  const next = params.get('next') || '/';
  const navigate = useNavigate();
  const { user, setUser } = useAuth();
  const [mode, setMode] = useState('login');
  const [form, setForm] = useState({ name: '', email: '', password: '' });
  const [error, setError] = useState('');
  const [fields, setFields] = useState({});
  const [busy, setBusy] = useState(false);

  if (user) return <Navigate to={safeNext(next)} replace />;

  function update(event) {
    setForm((current) => ({ ...current, [event.target.name]: event.target.value }));
  }

  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setError('');
    setFields({});
    try {
      const path = mode === 'login' ? '/api/auth/login' : '/api/auth/register';
      const body = mode === 'login'
        ? { email: form.email, password: form.password }
        : form;
      const data = await api(path, { method: 'POST', body });
      setUser(data.user);
      navigate(safeNext(next));
    } catch (err) {
      setError(err.message);
      setFields(err.fields || {});
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="split">
      <div className="intro">
        <p className="eyebrow">Passenger account</p>
        <h1>Sign in to hold a seat and keep the ticket.</h1>
        <p>
          Search stays open without an account. Booking, payment status and your PNR stay with the signed-in passenger.
        </p>
        <dl className="demo">
          <div>
            <dt>Passenger</dt>
            <dd>sandeep@lendi.ac.in</dd>
            <dd>Sandeep@123</dd>
          </div>
          <div>
            <dt>Administrator</dt>
            <dd>admin@lendi.ac.in</dd>
            <dd>Admin@123</dd>
          </div>
        </dl>
      </div>
      <form className="card form" onSubmit={submit}>
        <div className="tabs">
          <button type="button" className={mode === 'login' ? 'on' : ''} onClick={() => setMode('login')}>Sign in</button>
          <button type="button" className={mode === 'register' ? 'on' : ''} onClick={() => setMode('register')}>Create account</button>
        </div>
        {error ? <p className="banner">{error}</p> : null}
        {mode === 'register' ? (
          <Field label="Full name" error={fields.name}>
            <input name="name" value={form.name} onChange={update} autoComplete="name" />
          </Field>
        ) : null}
        <Field label="Email" error={fields.email}>
          <input name="email" type="email" value={form.email} onChange={update} autoComplete="email" />
        </Field>
        <Field label="Password" error={fields.password}>
          <input name="password" type="password" value={form.password} onChange={update} autoComplete={mode === 'login' ? 'current-password' : 'new-password'} />
        </Field>
        <button className="primary" type="submit" disabled={busy}>
          {busy ? 'Please wait…' : mode === 'login' ? 'Sign in' : 'Create account'}
        </button>
      </form>
    </section>
  );
}

function safeNext(next) {
  return next.startsWith('/') && !next.startsWith('//') ? next : '/';
}
