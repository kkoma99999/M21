import { useState, useRef, useEffect } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';

function ConfigDropdown({ active }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);

  useEffect(() => {
    function handleClick(e) {
      if (ref.current && !ref.current.contains(e.target)) setOpen(false);
    }
    document.addEventListener('mousedown', handleClick);
    return () => document.removeEventListener('mousedown', handleClick);
  }, []);

  return (
    <div ref={ref} style={{ position: 'relative' }}>
      <button
        onClick={() => setOpen(o => !o)}
        className={`nav-link ${active ? 'active' : ''}`}
      >
        Config ▾
      </button>
      {open && (
        <div className="dropdown-menu" onClick={() => setOpen(false)}>
          <Link to="/config/thresholds" className="dropdown-item">Severity Thresholds</Link>
          <Link to="/config/sources"    className="dropdown-item">Log Sources</Link>
          <Link to="/config/profiles"   className="dropdown-item">Traffic Profiles</Link>
          <div style={{ height: 1, background: 'var(--border-faint)', margin: '3px 0' }} />
          <Link to="/admin/upload"      className="dropdown-item">Upload Dataset</Link>
        </div>
      )}
    </div>
  );
}

export default function Header({ theme, onToggleTheme }) {
  const { pathname } = useLocation();
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  async function handleLogout() {
    await logout();
    navigate('/login', { replace: true });
  }

  const isAdmin = user?.role === 'admin';

  return (
    <header className="header">
      <div className="header-left">
        <div className="header-logo">OPS</div>
        <div>
          <div className="header-brand-title">SMEs // Security</div>
          <div className="header-brand-sub">network threat operations center</div>
        </div>
        <nav className="header-nav">
          <Link to="/"       className={`nav-link ${pathname === '/'       ? 'active' : ''}`}>Dashboard</Link>
          <Link to="/alerts"   className={`nav-link ${pathname === '/alerts'   ? 'active' : ''}`}>Investigation</Link>
          <Link to="/profiles" className={`nav-link ${pathname.startsWith('/profiles') ? 'active' : ''}`}>Profiles</Link>
          {isAdmin && (
            <>
              <Link to="/users" className={`nav-link ${pathname === '/users'   ? 'active' : ''}`}>Users</Link>
              <Link to="/audit" className={`nav-link ${pathname === '/audit'   ? 'active' : ''}`}>Audit</Link>
              <Link to="/logs"  className={`nav-link ${pathname === '/logs'    ? 'active' : ''}`}>Sys Logs</Link>
              <ConfigDropdown active={pathname.startsWith('/config')} />
            </>
          )}
        </nav>
      </div>

      <div className="header-right">
        <div className="live-badge">
          <span className="live-dot" />
          Live
        </div>

        <div className="user-chip">
          <span style={{
            fontFamily: 'var(--mono)', fontSize: 10, fontWeight: 700,
            color: isAdmin ? 'var(--amber)' : 'var(--green)',
            textTransform: 'uppercase', letterSpacing: '0.1em',
          }}>
            {isAdmin ? 'ADMIN' : 'ANLY'}
          </span>
          <div style={{ lineHeight: 1.3 }}>
            <div style={{ fontFamily: 'var(--mono)', fontSize: 11.5, fontWeight: 600, color: 'var(--text-high)' }}>
              {user?.username}
            </div>
            <div style={{ fontFamily: 'var(--mono)', fontSize: 9.5, color: 'var(--text-mid)', textTransform: 'capitalize' }}>
              {user?.role}
            </div>
          </div>
        </div>

        <button className="theme-btn" onClick={onToggleTheme} title="Toggle theme">
          {theme === 'dark' ? '☀' : '◑'}
        </button>

        <button
          className="btn"
          onClick={handleLogout}
          style={{ padding: '5px 11px', fontSize: 11, color: 'var(--red)', borderColor: 'rgba(255,23,68,.3)' }}
        >
          Sign Out
        </button>
      </div>
    </header>
  );
}
