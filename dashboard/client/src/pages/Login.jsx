import { useState } from 'react';
import { useNavigate, Navigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';

export default function Login() {
  const { user, login, loading } = useAuth();
  const navigate                 = useNavigate();
  const [username, setUsername]  = useState('');
  const [password, setPassword]  = useState('');
  const [error, setError]        = useState('');
  const [busy, setBusy]          = useState(false);

  if (loading) return <div className="loading"><div className="spinner" /></div>;
  if (user)    return <Navigate to="/" replace />;

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      await login(username.trim(), password);
      navigate('/', { replace: true });
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="login-bg">
      {/* Background decorative text */}
      <div style={{
        position: 'fixed', inset: 0,
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        pointerEvents: 'none', zIndex: 0,
        fontFamily: 'var(--mono)', fontSize: 11,
        color: 'rgba(0,230,118,0.03)',
        letterSpacing: '0.10em', lineHeight: 2.2,
        textAlign: 'center', padding: '0 20%',
        wordBreak: 'break-all',
      }}>
        NETWORK FLOW ANALYSIS · THREAT DETECTION · ANOMALY SCORING · INCIDENT RESPONSE · RISK CLASSIFICATION · PACKET INSPECTION · INTRUSION DETECTION · BEHAVIORAL ANALYSIS · NETWORK FLOW ANALYSIS · THREAT DETECTION · ANOMALY SCORING · INCIDENT RESPONSE · RISK CLASSIFICATION
      </div>

      <div className="login-card" style={{ position: 'relative', zIndex: 1 }}>
        
        <div style={{ display: 'flex', justifyContent: 'center', marginBottom: '16px' }}>
          <img src="/image.png" alt="Logo" style={{ width: '100%', maxWidth: 220, height: 'auto', objectFit: 'contain' }} />
        </div>
        <div className="login-title">Login</div>
        

        <form onSubmit={handleSubmit} className="login-form">
          {error && <div className="login-error">ERR: {error}</div>}

          <div className="login-field">
            <label className="login-label">UserName</label>
            <input
              className="login-input"
              type="text"
              value={username}
              onChange={e => setUsername(e.target.value)}
              placeholder="enter username"
              autoFocus
              autoComplete="username"
              required
            />
          </div>

          <div className="login-field">
            <label className="login-label">password</label>
            <input
              className="login-input"
              type="password"
              value={password}
              onChange={e => setPassword(e.target.value)}
              placeholder="enter password"
              autoComplete="current-password"
              required
            />
          </div>

          <button className="login-btn" type="submit" disabled={busy}>
            {busy
              ? <><div className="spinner" style={{ width: 14, height: 14, borderTopColor: '#020904' }} /> VERIFYING…</>
              : '▶ LOGIN'}
          </button>
        </form>

        <div className="login-hint">
          Default credentials:<br />
          <code>admin / Admin123!</code>&nbsp;&nbsp;·&nbsp;&nbsp;<code>analyst / Analyst123!</code>
        </div>
      </div>
    </div>
  );
}
