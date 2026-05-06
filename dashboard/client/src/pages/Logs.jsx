import { useState, useEffect, useCallback } from 'react';
import { Search } from 'lucide-react';
import { apiFetch } from '../utils/api.js';

const LEVEL_COLOR = {
  INFO:  'var(--cyan)',
  WARN:  'var(--amber)',
  ERROR: 'var(--red)',
};

export default function Logs() {
  // allEntries = everything returned by server (search-filtered only, never level-filtered)
  const [allEntries, setAllEntries] = useState([]);
  const [loading, setLoading]       = useState(true);
  const [level, setLevel]           = useState('all');   // client-side filter only
  const [search, setSearch]         = useState('');
  const [clearing, setClearing]     = useState(false);

  const load = useCallback(async () => {
    try {
      // Only send search to server — level filtering is done client-side so counts stay stable
      const params = new URLSearchParams({ limit: 500, level: 'all', search });
      const res = await apiFetch(`/api/logs?${params}`);
      if (res.ok) setAllEntries(await res.json());
    } catch {}
    setLoading(false);
  }, [search]);

  useEffect(() => {
    load();
    const id = setInterval(load, 5000);
    return () => clearInterval(id);
  }, [load]);

  // Level filter applied locally — counts always reflect the full allEntries set
  const entries = level === 'all'
    ? allEntries
    : allEntries.filter(e => e.level === level);

  const counts = { INFO: 0, WARN: 0, ERROR: 0 };
  allEntries.forEach(e => { if (counts[e.level] !== undefined) counts[e.level]++; });

  async function clearLogs() {
    if (!window.confirm('Clear all logs? This cannot be undone.')) return;
    setClearing(true);
    await apiFetch('/api/logs', { method: 'DELETE' });
    setAllEntries([]);
    setClearing(false);
  }

  const tabs = [
    { id: 'all',   label: 'All',   value: allEntries.length, color: 'var(--text-mid)' },
    { id: 'INFO',  label: 'INFO',  value: counts.INFO,       color: 'var(--cyan)'     },
    { id: 'WARN',  label: 'WARN',  value: counts.WARN,       color: 'var(--amber)'    },
    { id: 'ERROR', label: 'ERROR', value: counts.ERROR,      color: 'var(--red)'      },
  ];

  return (
    <div className="inv-page">
      <div className="inv-header">
        <div>
          <h1 className="inv-title">System Logs</h1>
          <p className="inv-sub">Server-side activity log — auto-refreshes every 5 s</p>
        </div>
        <button className="btn" onClick={clearLogs} disabled={clearing}
          style={{ color: 'var(--red)', borderColor: 'var(--red)' }}>
          {clearing ? 'Clearing…' : '🗑 Clear Logs'}
        </button>
      </div>

      {/* Stat tabs + search */}
      <div style={{ display: 'flex', gap: 10, marginBottom: 18, flexWrap: 'wrap', alignItems: 'center' }}>
        {tabs.map(({ id, label, value, color }) => (
          <button key={id} onClick={() => setLevel(id)} style={{
            display: 'flex', flexDirection: 'column', alignItems: 'center',
            padding: '8px 16px', borderRadius: 'var(--r-md)', cursor: 'pointer',
            border: `1px solid ${level === id ? color : 'var(--border-subtle)'}`,
            background: level === id
              ? `color-mix(in srgb, ${color} 12%, transparent)` : 'var(--bg-card)',
            backdropFilter: 'blur(14px)', gap: 2, minWidth: 64,
            transition: 'all 0.15s ease',
          }}>
            <span style={{ fontSize: 20, fontWeight: 800, fontFamily: 'var(--mono)', color, lineHeight: 1 }}>{value}</span>
            <span style={{ fontSize: 9.5, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.1em', color: 'var(--text-mid)' }}>{label}</span>
          </button>
        ))}

        <div style={{ position: 'relative', flex: '1 1 220px', minWidth: 180, marginLeft: 'auto' }}>
          <span style={{
            position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)',
            color: 'var(--text-low)', pointerEvents: 'none', display: 'flex',
          }}><Search size={14} /></span>
          <input
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder="Search log messages…"
            style={{
              width: '100%', padding: '7px 10px 7px 30px',
              borderRadius: 'var(--r-sm)', border: '1px solid var(--border-default)',
              background: 'var(--bg-surface)', color: 'var(--text-high)',
              fontSize: 12.5, fontFamily: 'var(--sans)', outline: 'none',
            }}
            onFocus={e => e.target.style.borderColor = 'var(--cyan)'}
            onBlur={e => e.target.style.borderColor  = 'var(--border-default)'}
          />
        </div>

        {/* Filtered count indicator */}
        {level !== 'all' && (
          <span style={{ fontSize: 11, color: 'var(--text-low)', whiteSpace: 'nowrap' }}>
            Showing {entries.length} of {allEntries.length}
          </span>
        )}
      </div>

      {loading ? (
        <div className="loading"><div className="spinner" />Loading logs…</div>
      ) : (
        <div className="card">
          <div className="tbl-scroll" style={{ maxHeight: '68vh' }}>
            <table className="tbl">
              <thead>
                <tr>
                  <th style={{ width: 200 }}>Timestamp</th>
                  <th style={{ width: 80  }}>Level</th>
                  <th>Message</th>
                </tr>
              </thead>
              <tbody>
                {entries.length === 0 && (
                  <tr>
                    <td colSpan={3} style={{
                      textAlign: 'center', padding: '36px 0',
                      color: 'var(--text-low)', fontFamily: 'var(--sans)',
                    }}>
                      No log entries{level !== 'all' ? ` at ${level} level` : ''}
                    </td>
                  </tr>
                )}
                {entries.map((e, i) => {
                  const clr = LEVEL_COLOR[e.level] || 'var(--text-mid)';
                  return (
                    <tr key={i}>
                      <td style={{ color: 'var(--text-mid)', fontSize: 11 }}>
                        {e.timestamp ? new Date(e.timestamp).toLocaleString() : '—'}
                      </td>
                      <td>
                        <span className="badge" style={{
                          color: clr,
                          background: `color-mix(in srgb, ${clr} 12%, transparent)`,
                          border: `1px solid color-mix(in srgb, ${clr} 30%, transparent)`,
                        }}>
                          {e.level}
                        </span>
                      </td>
                      <td style={{ fontFamily: 'var(--mono)', fontSize: 12 }}>{e.message}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
