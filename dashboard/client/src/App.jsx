import { useState, useEffect, useCallback } from 'react';
import { BrowserRouter, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { Sun, Moon } from 'lucide-react';
import { AuthProvider, useAuth } from './context/AuthContext.jsx';
import { apiFetch } from './utils/api.js';
import { POLL } from './utils/constants.js';
import { API } from './utils/endpoints.js';
import Header            from './components/Header.jsx';
import Dashboard         from './pages/Dashboard.jsx';
import AlertInvestigation from './pages/AlertInvestigation.jsx';
import Login             from './pages/Login.jsx';
import Logs              from './pages/Logs.jsx';
import ConfigThresholds  from './pages/ConfigThresholds.jsx';
import ConfigSources     from './pages/ConfigSources.jsx';
import ConfigProfiles    from './pages/ConfigProfiles.jsx';
import AdminUpload       from './pages/AdminUpload.jsx';
import UserManagement    from './pages/UserManagement.jsx';
import UserProfile       from './pages/UserProfile.jsx';
import AuditTrail        from './pages/AuditTrail.jsx';

function ProtectedRoute({ children, adminOnly = false }) {
  const { user, loading } = useAuth();
  if (loading) return <div className="loading"><div className="spinner" /></div>;
  if (!user)   return <Navigate to="/login" replace />;
  if (adminOnly && user.role !== 'admin') return <Navigate to="/" replace />;
  return children;
}

const PAGE_NAMES = {
  '/':                  ['SOC', 'Dashboard'],
  '/alerts':            ['SOC', 'Investigation'],
  '/profiles':          ['SOC', 'Profiles'],
  '/users':             ['Admin', 'User Management'],
  '/audit':             ['Admin', 'Audit Trail'],
  '/logs':              ['Admin', 'System Logs'],
  '/config/thresholds': ['Config', 'Thresholds'],
  '/config/sources':    ['Config', 'Log Sources'],
  '/config/profiles':   ['Config', 'Traffic Profiles'],
  '/admin/upload':      ['Config', 'Upload Dataset'],
};

function TopBar({ progress, lastUpdated, theme, onToggleTheme }) {
  const { pathname } = useLocation();

  const entry = Object.entries(PAGE_NAMES)
    .sort((a, b) => b[0].length - a[0].length)
    .find(([k]) => pathname === k || (k !== '/' && pathname.startsWith(k)));
  const [section, page] = entry?.[1] ?? ['SOC', 'Dashboard'];

  return (
    <div className="topbar">
      <div className="tb-breadcrumb">
        <span className="tb-bc-root">{section}</span>
        <span className="tb-bc-sep">›</span>
        <span className="tb-bc-cur">{page}</span>
      </div>
      <div className="topbar-right">
        <div className="live-chip">
          <span className="live-dot" />
          LIVE
        </div>
        {lastUpdated && (
          <div className="tb-stat">
            Updated <strong>{lastUpdated.toLocaleTimeString()}</strong>
          </div>
        )}
        {progress && (
          <div className="tb-stat">
            <strong>{progress.seen?.toLocaleString()}</strong>
            &nbsp;/ {progress.total?.toLocaleString()} events
          </div>
        )}
        <button
          onClick={onToggleTheme}
          title={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
          style={{
            background: 'none', border: '1px solid var(--border-default)',
            color: 'var(--text-mid)', cursor: 'pointer',
            padding: '4px 7px', display: 'flex', alignItems: 'center',
            transition: 'color 0.15s, border-color 0.15s',
          }}
          onMouseEnter={e => { e.currentTarget.style.color = 'var(--text-high)'; e.currentTarget.style.borderColor = 'var(--text-mid)'; }}
          onMouseLeave={e => { e.currentTarget.style.color = 'var(--text-mid)';  e.currentTarget.style.borderColor = 'var(--border-default)'; }}
        >
          {theme === 'dark' ? <Sun size={14} /> : <Moon size={14} />}
        </button>
      </div>
    </div>
  );
}

function AppShell() {
  const { user, loading } = useAuth();
  const [criticalCount, setCriticalCount] = useState(0);
  const [progress, setProgress]           = useState(null);
  const [lastUpdated, setLastUpdated]     = useState(null);
  const [theme, setTheme] = useState(() => localStorage.getItem('soc-theme') || 'dark');

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    localStorage.setItem('soc-theme', theme);
  }, [theme]);

  function toggleTheme() {
    setTheme(t => t === 'dark' ? 'light' : 'dark');
  }

  const pollStats = useCallback(async () => {
    if (!user) return;
    try {
      const r = await apiFetch(API.dashboard);
      const d = await r.json();
      setCriticalCount(d?.metrics?.criticalCount ?? 0);
      setProgress(d?.progress ?? null);
      setLastUpdated(new Date());
    } catch (e) {
      console.warn('[AppShell] stats poll failed:', e.message);
    }
  }, [user]);

  useEffect(() => {
    if (!user) return;
    pollStats();
    const id = setInterval(pollStats, POLL.headerStats);
    return () => clearInterval(id);
  }, [user, pollStats]);

  if (loading) return <div className="loading"><div className="spinner" /></div>;

  if (!user) {
    return (
      <Routes>
        <Route path="/login" element={<Login />} />
        <Route path="*" element={<Navigate to="/login" replace />} />
      </Routes>
    );
  }

  return (
    <div className="shell">
      <Header criticalCount={criticalCount} theme={theme} />
      <div className="shell-right">
        <TopBar progress={progress} lastUpdated={lastUpdated} theme={theme} onToggleTheme={toggleTheme} />
        <main className="shell-content">
          <Routes>
            <Route path="/login" element={<Navigate to="/" replace />} />
            <Route path="/" element={
              <ProtectedRoute><Dashboard /></ProtectedRoute>
            } />
            <Route path="/alerts" element={
              <ProtectedRoute><AlertInvestigation /></ProtectedRoute>
            } />
            <Route path="/profiles" element={
              <ProtectedRoute><UserProfile /></ProtectedRoute>
            } />
            <Route path="/profiles/:ip" element={
              <ProtectedRoute><UserProfile /></ProtectedRoute>
            } />
            <Route path="/users" element={
              <ProtectedRoute adminOnly><UserManagement /></ProtectedRoute>
            } />
            <Route path="/audit" element={
              <ProtectedRoute adminOnly><AuditTrail /></ProtectedRoute>
            } />
            <Route path="/logs" element={
              <ProtectedRoute adminOnly><Logs /></ProtectedRoute>
            } />
            <Route path="/config/thresholds" element={
              <ProtectedRoute adminOnly><ConfigThresholds /></ProtectedRoute>
            } />
            <Route path="/config/sources" element={
              <ProtectedRoute adminOnly><ConfigSources /></ProtectedRoute>
            } />
            <Route path="/config/profiles" element={
              <ProtectedRoute adminOnly><ConfigProfiles /></ProtectedRoute>
            } />
            <Route path="/admin/upload" element={
              <ProtectedRoute adminOnly><AdminUpload /></ProtectedRoute>
            } />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </main>
      </div>
    </div>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <AppShell />
      </AuthProvider>
    </BrowserRouter>
  );
}
