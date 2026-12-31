import { useState } from 'react';
import { KeyRound, ShieldCheck, RefreshCw, LogOut, LockKeyhole } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../features/auth/useAuth';
import { api } from '../lib/api';

export default function SecurityPage() {
  const { user, refreshSession, logout } = useAuth();
  const navigate = useNavigate();
  const [busy, setBusy] = useState('');
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');

  async function runCheck(label, action) {
    setBusy(label);
    setError('');
    setResult(null);

    try {
      const data = await action();
      setResult({ title: label, status: 200, data });
    } catch (err) {
      setResult({
        title: label,
        status: err.status || 'Error',
        detail: err.message || 'The request failed.',
      });
    } finally {
      setBusy('');
    }
  }

  async function handleRefresh() {
    await runCheck('Session refresh', async () => {
      const current = await refreshSession();
      return {
        message: 'Session refreshed successfully. Token values are not displayed.',
        account: current?.email || user?.email || 'Authenticated account',
      };
    });
  }

  async function handleLogout() {
    setBusy('Logout');
    setError('');

    try {
      await logout();
      navigate('/login', { replace: true });
    } catch (err) {
      setError(err.message || 'Logout could not be completed.');
    } finally {
      setBusy('');
    }
  }

  function roleCheck(path, label) {
    return runCheck(label, () => api(path));
  }

  return (
    <div className="content-section security-workspace">
      <div className="section-heading">
        <div>
          <span className="eyebrow">ACCOUNT PROTECTION</span>
          <h2>Security &amp; API checks</h2>
          <p className="muted">
            Refresh your session and inspect live authorization checks.
            Sensitive token values are never displayed.
          </p>
        </div>
      </div>

      {error && <p className="error-message" role="alert">{error}</p>}

      <div className="security-grid">
        <section className="parent-panel security-panel">
          <div className="parent-panel-heading">
            <div>
              <span className="eyebrow">AUTHENTICATION</span>
              <h3>Session controls</h3>
            </div>
            <KeyRound size={22} />
          </div>
          <p className="muted">
            Refresh your authenticated session. Refresh-token rotation is
            handled by the server using secure cookies.
          </p>
          <button
            type="button"
            className="primary-button"
            disabled={Boolean(busy)}
            onClick={handleRefresh}
          >
            <RefreshCw size={16} />
            {busy === 'Session refresh' ? 'Refreshing…' : 'Refresh session'}
          </button>
          <button
            type="button"
            className="secondary-button security-logout"
            disabled={Boolean(busy)}
            onClick={handleLogout}
          >
            <LogOut size={16} />
            {busy === 'Logout' ? 'Signing out…' : 'Logout / revoke session'}
          </button>
        </section>

        <section className="parent-panel security-panel">
          <div className="parent-panel-heading">
            <div>
              <span className="eyebrow">AUTHORIZATION</span>
              <h3>Role checks</h3>
            </div>
            <ShieldCheck size={22} />
          </div>
          <p className="muted">
            Test the protected admin and parent endpoints. An account without
            the required role should receive HTTP 403.
          </p>
          <div className="security-actions">
            <button
              type="button"
              className="secondary-button"
              disabled={Boolean(busy)}
              onClick={() => roleCheck('/admin/dashboard', 'Admin endpoint')}
            >
              Try admin endpoint
            </button>
            <button
              type="button"
              className="secondary-button"
              disabled={Boolean(busy)}
              onClick={() => roleCheck('/parent/dashboard', 'Parent endpoint')}
            >
              Try parent endpoint
            </button>
          </div>
        </section>

        <section className="parent-panel security-panel security-result">
          <div className="parent-panel-heading">
            <div>
              <span className="eyebrow">LIVE RESPONSE</span>
              <h3>API response</h3>
            </div>
            <LockKeyhole size={22} />
          </div>
          <p className="muted">
            {busy ? `Running ${busy}…` : 'Responses appear here after an action.'}
          </p>
          <pre className="security-output" aria-live="polite">
            {result
              ? JSON.stringify(result, null, 2)
              : 'No request has been run yet. Authentication tokens are never shown.'}
          </pre>
        </section>
      </div>
    </div>
  );
}
