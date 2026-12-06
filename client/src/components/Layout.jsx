import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useState } from 'react';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';

const STEPS = [
  { path: '/', label: 'Search' },
  { path: '/results', label: 'Flights' },
  { path: '/passengers', label: 'Passengers' },
  { path: '/payment', label: 'Payment' },
  { path: '/confirmation', label: 'Ticket' },
];

export default function Layout() {
  const { user, setUser } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [menuOpen, setMenuOpen] = useState(false);
  const stepIndex = STEPS.findIndex((step) =>
    step.path === '/confirmation'
      ? location.pathname.startsWith('/confirmation')
      : location.pathname === step.path,
  );
  const showSteps = stepIndex >= 0 && !['/login', '/bookings', '/admin'].includes(location.pathname);

  async function logout() {
    await api('/api/auth/logout', { method: 'POST' });
    setUser(null);
    setMenuOpen(false);
    navigate('/');
  }

  return (
    <div className="shell">
      <header className="topbar">
        <NavLink to="/" className="brand">
          <span className="mark" aria-hidden="true">AR</span>
          <span>
            <strong>Aarohi Air</strong>
            <small>Ticket desk</small>
          </span>
        </NavLink>
        <button className="menu-toggle" type="button" aria-label="Toggle navigation" aria-expanded={menuOpen} onClick={() => setMenuOpen((open) => !open)}>
          <span /><span /><span />
        </button>
        <nav className={`nav ${menuOpen ? 'open' : ''}`}>
          <NavLink to="/" onClick={() => setMenuOpen(false)}>Search</NavLink>
          {user ? <NavLink to="/bookings" onClick={() => setMenuOpen(false)}>My bookings</NavLink> : null}
          {user?.role === 'administrator' ? <NavLink to="/admin" onClick={() => setMenuOpen(false)}>Flights</NavLink> : null}
          {user ? (
            <button type="button" className="text-button" onClick={logout}>
              Sign out
            </button>
          ) : (
            <NavLink to="/login" onClick={() => setMenuOpen(false)}>Sign in</NavLink>
          )}
        </nav>
      </header>
      {showSteps ? (
        <ol className="steps">
          {STEPS.map((step, index) => (
            <li key={step.label} className={index === stepIndex ? 'current' : index < stepIndex ? 'done' : ''}>
              {step.label}
            </li>
          ))}
        </ol>
      ) : null}
      <main>
        <Outlet />
      </main>
      <footer>
        Academic prototype for the Airline Ticket Booking System. Schedules are sample data and card payment is simulated.
      </footer>
    </div>
  );
}
