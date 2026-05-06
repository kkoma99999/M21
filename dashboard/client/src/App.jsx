import { useState, useEffect } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext.jsx';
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

function AppShell() {
  const { user } = useAuth();
  const [theme, setTheme] = useState(
    () => localStorage.getItem('soc-theme') || 'dark'
  );

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    localStorage.setItem('soc-theme', theme);
  }, [theme]);

  const toggleTheme = () => setTheme(t => (t === 'dark' ? 'light' : 'dark'));

  return (
    <div className="app">
      {user && <Header theme={theme} onToggleTheme={toggleTheme} />}
      <main className={user ? 'main' : ''}>
        <Routes>
          <Route path="/login" element={<Login />} />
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
