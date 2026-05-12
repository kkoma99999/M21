import { useState, useRef, useEffect } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { LayoutDashboard, ScanSearch, UserRound, UserCog, ScrollText, Terminal, Settings } from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';

function ConfigGroup({ active }) {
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
      <div
        className={`sb-item ${active ? 'active' : ''}`}
        onClick={() => setOpen(o => !o)}
      >
        <span className="sb-ico"><Settings size={15} /></span>
        Config
        <span style={{ marginLeft: 'auto', fontSize: 9, opacity: 0.5 }}>{open ? '▲' : '▼'}</span>
      </div>
      {open && (
        <div style={{ paddingLeft: 8 }} onClick={() => setOpen(false)}>
          <Link to="/config/thresholds" className="sb-item" style={{ fontSize: 12 }}>
            <span className="sb-ico" style={{ fontSize: 10 }}>—</span>Thresholds
          </Link>
          <Link to="/config/sources" className="sb-item" style={{ fontSize: 12 }}>
            <span className="sb-ico" style={{ fontSize: 10 }}>—</span>Log Sources
          </Link>
          <Link to="/config/profiles" className="sb-item" style={{ fontSize: 12 }}>
            <span className="sb-ico" style={{ fontSize: 10 }}>—</span>Traffic Profiles
          </Link>
          <Link to="/admin/upload" className="sb-item" style={{ fontSize: 12 }}>
            <span className="sb-ico" style={{ fontSize: 10 }}>—</span>Upload Dataset
          </Link>
        </div>
      )}
    </div>
  );
}

export default function Header({ criticalCount, theme = 'dark' }) {
  const { pathname } = useLocation();
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const logoSrc = theme === 'light' ? '/logo-light.png' : '/logo-dark.png';

  async function handleLogout() {
    await logout();
    navigate('/login', { replace: true });
  }

  const isAdmin = user?.role === 'admin';
  const isActive = (path) => path === '/' ? pathname === '/' : pathname.startsWith(path);

  return (
    <aside className="sidebar">
      {/* Logo */}
      <div className="sb-logo-area">
        <img
          src={logoSrc}
          alt="SMEs Security Logo"
          style={{ width: '100%', height: 'auto', display: 'block' }}
        />
      </div>

      {/* Navigation */}
      <nav className="sb-nav">
        <div style={{ marginBottom: 4 }}>
          <div className="sb-group-label">Monitor</div>
          {[
            { to: '/',        Icon: LayoutDashboard, label: 'Dashboard'   },
            { to: '/alerts',  Icon: ScanSearch,      label: 'Investigation' },
            { to: '/profiles',Icon: UserRound,        label: 'Profiles'   },
          ].map(({ to, Icon, label }) => (
            <Link key={to} to={to} className={`sb-item ${isActive(to) ? 'active' : ''}`}>
              <span className="sb-ico"><Icon size={15} /></span>
              {label}
              {to === '/' && criticalCount > 0 && <span className="sb-badge">{criticalCount}</span>}
            </Link>
          ))}
        </div>

        {isAdmin && (
          <>
            <div className="sb-sep" />
            <div style={{ marginBottom: 4 }}>
              <div className="sb-group-label">Admin</div>
              {[
                { to: '/users', Icon: UserCog,    label: 'User Management' },
                { to: '/audit', Icon: ScrollText, label: 'Audit Trail'     },
                { to: '/logs',  Icon: Terminal,   label: 'Sys Logs'        },
              ].map(({ to, Icon, label }) => (
                <Link key={to} to={to} className={`sb-item ${isActive(to) ? 'active' : ''}`}>
                  <span className="sb-ico"><Icon size={15} /></span>
                  {label}
                </Link>
              ))}
            </div>
            <div className="sb-sep" />
            <div>
              <div className="sb-group-label">Config</div>
              <ConfigGroup active={pathname.startsWith('/config') || pathname.startsWith('/admin')} />
            </div>
          </>
        )}
      </nav>

      {/* User footer */}
      <div className="sb-footer">
        <div className="sb-user">
          <div className="sb-av">{user?.username?.[0]?.toUpperCase() || 'U'}</div>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div className="sb-uname">{user?.username}</div>
            <div className="sb-urole" style={{ textTransform: 'capitalize' }}>{user?.role}</div>
          </div>
          <button
            onClick={handleLogout}
            title="Sign out"
            style={{
              background: 'none', border: 'none', cursor: 'pointer',
              color: 'var(--text-mid)', fontSize: 13, padding: '2px 4px',
              flexShrink: 0,
            }}
          >
            ⏻
          </button>
        </div>
      </div>
    </aside>
  );
}
