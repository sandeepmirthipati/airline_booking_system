import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { useAuth } from './auth.jsx';
import Layout from './components/Layout.jsx';
import AdminPage from './pages/AdminPage.jsx';
import AuthPage from './pages/AuthPage.jsx';
import BookingsPage from './pages/BookingsPage.jsx';
import PassengersPage from './pages/PassengersPage.jsx';
import PaymentPage from './pages/PaymentPage.jsx';
import ResultsPage from './pages/ResultsPage.jsx';
import SearchPage from './pages/SearchPage.jsx';
import TicketPage from './pages/TicketPage.jsx';

function RequireAuth({ children }) {
  const { user, ready } = useAuth();
  const location = useLocation();
  if (!ready) return <p className="muted">Checking your session…</p>;
  if (!user) return <Navigate to={`/login?next=${encodeURIComponent(location.pathname)}`} replace />;
  return children;
}

function RequireAdmin({ children }) {
  const { user, ready } = useAuth();
  if (!ready) return <p className="muted">Checking your session…</p>;
  if (!user) return <Navigate to="/login?next=/admin" replace />;
  if (user.role !== 'administrator') return <Navigate to="/" replace />;
  return children;
}

export default function App() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route path="/" element={<SearchPage />} />
        <Route path="/login" element={<AuthPage />} />
        <Route path="/results" element={<ResultsPage />} />
        <Route path="/passengers" element={<PassengersPage />} />
        <Route path="/payment" element={<PaymentPage />} />
        <Route path="/confirmation/:bookingId" element={<RequireAuth><TicketPage /></RequireAuth>} />
        <Route path="/bookings" element={<RequireAuth><BookingsPage /></RequireAuth>} />
        <Route path="/admin" element={<RequireAdmin><AdminPage /></RequireAdmin>} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  );
}
