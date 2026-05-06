import { useState, useEffect, useMemo } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Search } from 'lucide-react';
import { apiFetch } from '../utils/api.js';

// ── Helpers ───────────────────────────────────────────────────────────────────

function timeAgo(ts) {
  if (!ts) return '—';
  const diff = Date.now() - new Date(ts).getTime();
  if (isNaN(diff)) return ts;
  const m = Math.floor(diff / 60000);
  if (m < 1)   return 'just now';
  if (m < 60)  return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24)  return `${h}h ago`;
  return `${Math.floor(h / 24)}d ago`;
}

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

const SEV_ORDER = { CRITICAL: 0, RED: 1, YELLOW: 2 };

const SEV_STYLE = {
  CRITICAL: { badge: 'badge badge-critical', color: 'var(--red)'    },
  RED:      { badge: 'badge badge-red',      color: 'var(--orange)' },
  YELLOW:   { badge: 'badge badge-yellow',   color: 'var(--amber)'  },
};

const STATUS_STYLE = {
  Open:         { color: 'var(--red)',   bg: 'var(--red-soft)'   },
  Acknowledged: { color: 'var(--amber)', bg: 'var(--amber-soft)' },
  Closed:       { color: 'var(--green)', bg: 'var(--green-soft)' },
};

// ── Stat chip ─────────────────────────────────────────────────────────────────
function StatChip({ label, value, color, onClick, active }) {
  return (
    <button
      onClick={onClick}
      style={{
        display: 'flex', flexDirection: 'column', alignItems: 'center',
        padding: '10px 18px', borderRadius: 'var(--r-md)',
        border: `1px solid ${active ? color : 'var(--border-subtle)'}`,
        background: active ? `color-mix(in srgb, ${color} 12%, transparent)` : 'var(--bg-card)',
        cursor: onClick ? 'pointer' : 'default',
        transition: 'all 0.16s ease', gap: 3, minWidth: 80,
        backdropFilter: 'blur(14px)',
      }}
    >
      <span style={{ fontSize: 22, fontWeight: 800, fontFamily: 'var(--mono)', color, lineHeight: 1 }}>
        {value}
      </span>
      <span style={{ fontSize: 9.5, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.1em', color: 'var(--text-mid)' }}>
        {label}
      </span>
    </button>
  );
}

// ── Filter pill ───────────────────────────────────────────────────────────────
function Pill({ label, active, color, onClick }) {
  return (
    <button
      onClick={onClick}
      style={{
        padding: '4px 12px', borderRadius: 99, fontSize: 11.5, fontWeight: 600,
        border: `1px solid ${active ? (color || 'var(--cyan)') : 'var(--border-default)'}`,
        background: active ? `color-mix(in srgb, ${color || 'var(--cyan)'} 14%, transparent)` : 'transparent',
        color: active ? (color || 'var(--cyan)') : 'var(--text-mid)',
        cursor: 'pointer', transition: 'all 0.14s ease', whiteSpace: 'nowrap',
      }}
    >
      {label}
    </button>
  );
}

// ── Score bar ─────────────────────────────────────────────────────────────────
function ScoreBar({ label, value, color, pct }) {
  const barPct = pct !== undefined ? pct : value * 100;
  return (
    <div style={{ marginBottom: 8 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 3 }}>
        <span style={{ fontSize: 11, color: 'var(--text-mid)' }}>{label}</span>
        <span style={{ fontSize: 11, fontFamily: 'var(--mono)', fontWeight: 700, color }}>
          {value.toFixed(3)}
        </span>
      </div>
      <div style={{ height: 5, borderRadius: 3, background: 'var(--bg-surface)', overflow: 'hidden' }}>
        <div style={{
          height: '100%', width: `${Math.min(100, barPct)}%`,
          background: color, borderRadius: 3,
          transition: 'width 0.4s ease',
        }} />
      </div>
    </div>
  );
}

// ── Detail panel ──────────────────────────────────────────────────────────────
function DetailPanel({ alert, onClose, onSave, saving, saved, onChange, onApprove, approving, approved }) {
  if (!alert) return null;
  const sev   = SEV_STYLE[alert.severity] || { badge: 'badge badge-yellow', color: 'var(--amber)' };
  const ss    = STATUS_STYLE[alert.status] || STATUS_STYLE.Open;

  const mlWeight  = 0.50; // approximation — real weights in thresholds
  const tmpWeight = 0.30;
  const locWeight = 0.20;

  return (
    <>
      {/* Backdrop */}
      <div
        onClick={onClose}
        style={{
          position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.45)',
          zIndex: 999, backdropFilter: 'blur(2px)',
        }}
      />
      {/* Panel */}
      <div style={{
        position: 'fixed', top: 0, right: 0, bottom: 0, width: 460,
        background: 'var(--bg-card)', borderLeft: '1px solid var(--border-default)',
        zIndex: 1000, overflowY: 'auto', display: 'flex', flexDirection: 'column',
        boxShadow: '-4px 0 32px rgba(0,0,0,0.4)',
      }}>
        {/* Header */}
        <div style={{
          padding: '18px 20px 14px', borderBottom: '1px solid var(--border-subtle)',
          position: 'sticky', top: 0, background: 'var(--bg-card)', zIndex: 1,
        }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
                <span style={{ fontFamily: 'var(--mono)', fontSize: 12, color: 'var(--cyan)', fontWeight: 700 }}>
                  {alert.alertId}
                </span>
                <span className={sev.badge}>{alert.severity}</span>
              </div>
              <div style={{ fontSize: 16, fontWeight: 700, color: 'var(--text-high)' }}>
                {alert.attackType}
              </div>
            </div>
            <button
              onClick={onClose}
              style={{
                background: 'none', border: 'none', cursor: 'pointer',
                color: 'var(--text-low)', fontSize: 20, lineHeight: 1, padding: 2,
              }}
            >
              ✕
            </button>
          </div>
        </div>

        <div style={{ padding: '16px 20px', flex: 1 }}>
          {/* Network info */}
          <div style={{
            background: 'var(--bg-surface)', borderRadius: 'var(--r-md)',
            padding: '12px 14px', marginBottom: 14,
            border: '1px solid var(--border-subtle)',
          }}>
            <div style={{ fontSize: 10, fontWeight: 700, textTransform: 'uppercase',
              letterSpacing: '0.1em', color: 'var(--text-low)', marginBottom: 10 }}>
              Network Details
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '6px 12px' }}>
              {[
                ['Time',     alert.timestamp ? new Date(alert.timestamp).toLocaleString() : '—'],
                ['Country',  alert.country  || '—'],
                ['Source IP', alert.sourceIP || '—'],
                ['Src Port',  alert.sourcePort || '—'],
                ['Dest IP',   alert.destIP   || '—'],
                ['Dst Port',  alert.destPort  || '—'],
                ['Protocol',  alert.protocol  || '—'],
                ['Day/Hour',  (alert.dayOfWeek != null && alert.hour != null)
                  ? `${DAYS[alert.dayOfWeek] || alert.dayOfWeek} ${String(alert.hour).padStart(2,'0')}:00`
                  : '—'],
              ].map(([k, v]) => (
                <div key={k}>
                  <div style={{ fontSize: 9.5, color: 'var(--text-low)', textTransform: 'uppercase', letterSpacing: '0.08em' }}>{k}</div>
                  <div style={{ fontSize: 12, fontFamily: 'var(--mono)', color: 'var(--text-high)', marginTop: 1 }}>{v}</div>
                </div>
              ))}
            </div>
          </div>

          {/* Profile link + Approve as Normal */}
          {alert.sourceIP && (
            <div style={{
              display: 'flex', gap: 8, marginBottom: 14, alignItems: 'center', flexWrap: 'wrap',
            }}>
              <Link
                to={`/profiles/${encodeURIComponent(alert.sourceIP)}`}
                style={{
                  flex: 1, padding: '7px 12px', background: 'var(--bg-elevated)',
                  border: '1px solid var(--border-strong)', color: 'var(--green)',
                  fontFamily: 'var(--condensed)', fontSize: 12, fontWeight: 700,
                  letterSpacing: '0.08em', textDecoration: 'none', textTransform: 'uppercase',
                  textAlign: 'center',
                }}
                onClick={onClose}
              >
                View IP Profile →
              </Link>
              <button
                onClick={onApprove}
                disabled={approving || approved}
                style={{
                  flex: 1, padding: '7px 12px',
                  background: approved ? 'rgba(0,230,118,0.12)' : 'var(--bg-elevated)',
                  border: `1px solid ${approved ? 'var(--green)' : 'var(--border)'}`,
                  color: approved ? 'var(--green)' : 'var(--text-mid)',
                  fontFamily: 'var(--condensed)', fontSize: 12, fontWeight: 700,
                  letterSpacing: '0.08em', cursor: approving || approved ? 'default' : 'pointer',
                  textTransform: 'uppercase',
                }}
              >
                {approved ? '✓ Approved' : approving ? 'Approving…' : 'Approve as Normal'}
              </button>
            </div>
          )}

          {/* Explanation */}
          {alert.explanation && (
            <div style={{
              background: 'var(--bg-surface)', borderRadius: 'var(--r-md)',
              padding: '10px 14px', marginBottom: 14,
              border: '1px solid var(--border-subtle)',
              fontSize: 12, color: 'var(--text-mid)', lineHeight: 1.6,
            }}>
              {alert.explanation}
            </div>
          )}

          {/* Score breakdown */}
          <div style={{
            background: 'var(--bg-surface)', borderRadius: 'var(--r-md)',
            padding: '12px 14px', marginBottom: 14,
            border: '1px solid var(--border-subtle)',
          }}>
            <div style={{ fontSize: 10, fontWeight: 700, textTransform: 'uppercase',
              letterSpacing: '0.1em', color: 'var(--text-low)', marginBottom: 12 }}>
              Score Breakdown
            </div>

            <div style={{ marginBottom: 10 }}>
              <div style={{ fontSize: 10, color: 'var(--text-low)', marginBottom: 6,
                textTransform: 'uppercase', letterSpacing: '0.08em' }}>
                ML Component Scores
              </div>
              <ScoreBar label={`Isolation Forest (${(thresholdWeights.if_weight * 100).toFixed(0)}%)`}  value={alert.ifScore  || 0} color="var(--cyan)"   />
              <ScoreBar label={`Autoencoder (${(thresholdWeights.ae_weight * 100).toFixed(0)}%)`}        value={alert.aeScore  || 0} color="var(--cyan)"   />
              <ScoreBar label={`Random Forest (${(thresholdWeights.rf_weight * 100).toFixed(0)}%)`}      value={alert.rfScore  || 0} color="var(--cyan)"   />
              <div style={{ borderTop: '1px solid var(--border-subtle)', marginTop: 6, paddingTop: 6 }}>
                <ScoreBar label="ML Composite" value={alert.mlScore || 0} color="var(--orange)" />
              </div>
            </div>

            <div>
              <div style={{ fontSize: 10, color: 'var(--text-low)', marginBottom: 6,
                textTransform: 'uppercase', letterSpacing: '0.08em' }}>
                Final Combination
              </div>
              <ScoreBar label="ML Composite" value={alert.mlScore || 0}
                color="var(--cyan)" pct={(thresholdWeights.ml_weight || mlWeight) * 100} />
              <ScoreBar label="Temporal Score" value={alert.temporalScore || 0}
                color="var(--amber)" pct={(thresholdWeights.temporal_weight || tmpWeight) * 100} />
              <ScoreBar label="Location Score" value={alert.locationScore || 0}
                color="var(--orange)" pct={(thresholdWeights.location_weight || locWeight) * 100} />
              <div style={{
                marginTop: 10, paddingTop: 10,
                borderTop: '1px solid var(--border-subtle)',
                display: 'flex', justifyContent: 'space-between', alignItems: 'center',
              }}>
                <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-mid)' }}>
                  Unified Risk Score
                </span>
                <span style={{
                  fontSize: 22, fontWeight: 800, fontFamily: 'var(--mono)',
                  color: alert.riskScore > 0.75 ? 'var(--red)'
                       : alert.riskScore > 0.5  ? 'var(--orange)'
                       : 'var(--amber)',
                }}>
                  {alert.riskScore.toFixed(3)}
                </span>
              </div>
            </div>
          </div>

          {/* Status & Notes */}
          <div style={{
            background: 'var(--bg-surface)', borderRadius: 'var(--r-md)',
            padding: '12px 14px', border: '1px solid var(--border-subtle)',
          }}>
            <div style={{ fontSize: 10, fontWeight: 700, textTransform: 'uppercase',
              letterSpacing: '0.1em', color: 'var(--text-low)', marginBottom: 12 }}>
              Investigation
            </div>

            <label style={{ display: 'block', fontSize: 11, color: 'var(--text-mid)', marginBottom: 4 }}>
              Status
            </label>
            <select
              className="sel"
              value={alert.status}
              onChange={e => onChange('status', e.target.value)}
              style={{
                width: '100%', marginBottom: 12,
                borderColor: ss.color, color: ss.color, background: ss.bg,
              }}
            >
              <option value="Open">Open</option>
              <option value="Acknowledged">Acknowledged</option>
              <option value="Closed">Closed</option>
            </select>

            <label style={{ display: 'block', fontSize: 11, color: 'var(--text-mid)', marginBottom: 4 }}>
              Notes
            </label>
            <textarea
              className="notes-field"
              rows={4}
              value={alert.notes}
              placeholder="Add investigation notes…"
              onChange={e => onChange('notes', e.target.value)}
              style={{ width: '100%', resize: 'vertical', marginBottom: 12 }}
            />

            <button
              className={`btn-save ${saved ? 'btn-saved' : ''}`}
              onClick={onSave}
              disabled={saving}
              style={{ width: '100%', padding: '8px', fontSize: 13 }}
            >
              {saving ? 'Saving…' : saved ? '✓ Saved' : 'Save Changes'}
            </button>
          </div>
        </div>
      </div>
    </>
  );
}

// Injected weight context (panel uses this for display — loaded lazily from thresholds)
let thresholdWeights = {
  ml_weight: 0.50, temporal_weight: 0.30, location_weight: 0.20,
  if_weight: 0.334, ae_weight: 0.333, rf_weight: 0.333,
};

// ── Main component ────────────────────────────────────────────────────────────
export default function AlertInvestigation() {
  const [alerts, setAlerts]       = useState([]);
  const [loading, setLoading]     = useState(true);
  const [saving, setSaving]       = useState({});
  const [saved, setSaved]         = useState({});
  const [selected, setSelected]   = useState(new Set());
  const [panelAlert, setPanelAlert] = useState(null);
  const [panelSaving, setPanelSaving] = useState(false);
  const [panelSaved,  setPanelSaved]  = useState(false);
  const [approving, setApproving] = useState(false);
  const [approved,  setApproved]  = useState(false);

  // Filters & sort
  const [search, setSearch]       = useState('');
  const [sevFilter, setSevFilter] = useState('All');
  const [statFilter, setStatFilter] = useState('All');
  const [sortKey, setSortKey]     = useState('timestamp');
  const [sortAsc, setSortAsc]     = useState(false);

  useEffect(() => {
    // Load threshold weights for detail panel display
    apiFetch('/api/config/thresholds').then(r => r.ok ? r.json() : null).then(d => {
      if (d) thresholdWeights = d;
    }).catch(() => {});
  }, []);

  useEffect(() => {
    function load() {
      apiFetch('/api/investigation')
        .then(r => r.json())
        .then(d => {
          setAlerts(d);
          setLoading(false);
          // Keep panel in sync with refreshed data
          setPanelAlert(prev => {
            if (!prev) return null;
            const updated = d.find(a => a.alertId === prev.alertId);
            return updated ? { ...updated, status: prev.status, notes: prev.notes } : prev;
          });
        })
        .catch(() => setLoading(false));
    }
    load();
    const id = setInterval(load, 5000);
    return () => clearInterval(id);
  }, []);

  // ── Stats ────────────────────────────────────────────────────────────────
  const stats = useMemo(() => {
    const s = { total: alerts.length, Open: 0, Acknowledged: 0, Closed: 0, CRITICAL: 0, RED: 0, YELLOW: 0 };
    alerts.forEach(a => {
      s[a.status]   = (s[a.status]   || 0) + 1;
      s[a.severity] = (s[a.severity] || 0) + 1;
    });
    return s;
  }, [alerts]);

  // ── Filtered + sorted list ───────────────────────────────────────────────
  const visible = useMemo(() => {
    let list = alerts;

    if (sevFilter !== 'All')  list = list.filter(a => a.severity === sevFilter);
    if (statFilter !== 'All') list = list.filter(a => a.status   === statFilter);

    if (search.trim()) {
      const q = search.toLowerCase();
      list = list.filter(a =>
        a.sourceIP?.toLowerCase().includes(q)   ||
        a.destIP?.toLowerCase().includes(q)     ||
        a.attackType?.toLowerCase().includes(q) ||
        a.explanation?.toLowerCase().includes(q)||
        a.alertId?.toLowerCase().includes(q)    ||
        a.sourcePort?.toString().includes(q)    ||
        a.destPort?.toString().includes(q)
      );
    }

    list = [...list].sort((a, b) => {
      let va, vb;
      if (sortKey === 'timestamp') {
        va = new Date(a.timestamp).getTime();
        vb = new Date(b.timestamp).getTime();
      } else if (sortKey === 'severity') {
        va = SEV_ORDER[a.severity] ?? 9;
        vb = SEV_ORDER[b.severity] ?? 9;
      } else if (sortKey === 'riskScore') {
        va = a.riskScore; vb = b.riskScore;
      } else if (sortKey === 'status') {
        const so = { Open: 0, Acknowledged: 1, Closed: 2 };
        va = so[a.status] ?? 9; vb = so[b.status] ?? 9;
      } else {
        va = a[sortKey]; vb = b[sortKey];
      }
      return sortAsc ? (va > vb ? 1 : -1) : (va < vb ? 1 : -1);
    });

    return list;
  }, [alerts, sevFilter, statFilter, search, sortKey, sortAsc]);

  // ── Mutations ────────────────────────────────────────────────────────────
  function updateAlert(id, field, value) {
    setAlerts(prev => prev.map(a => a.alertId === id ? { ...a, [field]: value } : a));
  }

  async function updateAlertStatus(alert, newStatus) {
    updateAlert(alert.alertId, 'status', newStatus);
    try {
      await apiFetch(`/api/investigation/${alert.alertId}`, {
        method: 'PUT',
        body: JSON.stringify({ status: newStatus, notes: alert.notes }),
      });
    } catch { /**/ }
  }

  async function saveAlert(alert) {
    const id = alert.alertId;
    setSaving(p => ({ ...p, [id]: true }));
    try {
      await apiFetch(`/api/investigation/${id}`, {
        method: 'PUT',
        body: JSON.stringify({ status: alert.status, notes: alert.notes }),
      });
      setSaved(p => ({ ...p, [id]: true }));
      setTimeout(() => setSaved(p => ({ ...p, [id]: false })), 2000);
    } catch { /**/ }
    setSaving(p => ({ ...p, [id]: false }));
  }

  async function approvePanelAlert() {
    if (!panelAlert) return;
    setApproving(true);
    try {
      await apiFetch(`/api/investigation/${panelAlert.alertId}/approve`, {
        method: 'POST',
        body: JSON.stringify({
          ip:         panelAlert.sourceIP,
          hour:       panelAlert.hour,
          dayOfWeek:  panelAlert.dayOfWeek,
          country:    panelAlert.country,
        }),
      });
      setApproved(true);
      // Auto-close to Acknowledged if still Open
      if (panelAlert.status === 'Open') {
        const updated = { ...panelAlert, status: 'Acknowledged', notes: (panelAlert.notes ? panelAlert.notes + '\n' : '') + 'Behavior approved as normal.' };
        setPanelAlert(updated);
        await apiFetch(`/api/investigation/${panelAlert.alertId}`, {
          method: 'PUT',
          body: JSON.stringify({ status: updated.status, notes: updated.notes }),
        });
        setAlerts(prev => prev.map(a => a.alertId === panelAlert.alertId ? { ...a, ...updated } : a));
      }
    } catch { /**/ }
    setApproving(false);
  }

  async function savePanelAlert() {
    if (!panelAlert) return;
    const id = panelAlert.alertId;
    setPanelSaving(true);
    try {
      await apiFetch(`/api/investigation/${id}`, {
        method: 'PUT',
        body: JSON.stringify({ status: panelAlert.status, notes: panelAlert.notes }),
      });
      // Sync back into alerts list
      setAlerts(prev => prev.map(a => a.alertId === id ? { ...a, ...panelAlert } : a));
      setPanelSaved(true);
      setTimeout(() => setPanelSaved(false), 2000);
    } catch { /**/ }
    setPanelSaving(false);
  }

  async function bulkUpdate(newStatus) {
    const ids = [...selected];
    setAlerts(prev => prev.map(a => selected.has(a.alertId) ? { ...a, status: newStatus } : a));
    await Promise.all(ids.map(id => {
      const a = alerts.find(x => x.alertId === id);
      if (!a) return;
      return apiFetch(`/api/investigation/${id}`, {
        method: 'PUT',
        body: JSON.stringify({ status: newStatus, notes: a.notes }),
      });
    }));
    setSelected(new Set());
  }

  function toggleSelect(id, e) {
    e.stopPropagation();
    setSelected(prev => {
      const n = new Set(prev);
      n.has(id) ? n.delete(id) : n.add(id);
      return n;
    });
  }

  function toggleSelectAll() {
    if (selected.size === visible.length) setSelected(new Set());
    else setSelected(new Set(visible.map(a => a.alertId)));
  }

  function toggleSort(key) {
    if (sortKey === key) setSortAsc(p => !p);
    else { setSortKey(key); setSortAsc(key === 'severity' || key === 'status'); }
  }

  function SortTh({ label, col, style }) {
    const active = sortKey === col;
    return (
      <th onClick={() => toggleSort(col)} style={{ cursor: 'pointer', userSelect: 'none', ...style }}>
        {label} {active ? (sortAsc ? '↑' : '↓') : <span style={{ opacity: 0.3 }}>↕</span>}
      </th>
    );
  }

  // ── Row style based on severity + status ─────────────────────────────────
  function rowStyle(a) {
    if (a.status === 'Closed') return { opacity: 0.45 };
    if (a.status === 'Open') {
      const accent = a.severity === 'CRITICAL' ? 'rgba(248,113,113,0.10)'
                   : a.severity === 'RED'      ? 'rgba(251,146,60,0.08)'
                   :                             'rgba(251,191,36,0.06)';
      return { background: accent };
    }
    return {};
  }

  function rowLeftBorder(a) {
    if (a.status !== 'Open') return {};
    const color = a.severity === 'CRITICAL' ? 'var(--red)'
                : a.severity === 'RED'      ? 'var(--orange)'
                :                             'var(--amber)';
    return { borderLeft: `3px solid ${color}` };
  }

  if (loading) return <div className="loading"><div className="spinner" />Loading alerts…</div>;

  return (
    <div className="inv-page">

      {/* ── Detail panel ────────────────────────────────────────────────── */}
      {panelAlert && (
        <DetailPanel
          alert={panelAlert}
          onClose={() => { setPanelAlert(null); setApproved(false); }}
          onSave={savePanelAlert}
          saving={panelSaving}
          saved={panelSaved}
          onChange={(field, value) => setPanelAlert(p => ({ ...p, [field]: value }))}
          onApprove={approvePanelAlert}
          approving={approving}
          approved={approved}
        />
      )}

      {/* ── Header ──────────────────────────────────────────────────────── */}
      <div className="inv-header">
        <div>
          <h1 className="inv-title">Alert Investigation Log</h1>
          <p className="inv-sub">Click any row to view full details — auto-refreshes every 5 s</p>
        </div>
        <Link to="/" className="btn">← Dashboard</Link>
      </div>

      {/* ── Stats bar ───────────────────────────────────────────────────── */}
      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginBottom: 18 }}>
        <StatChip label="Total"        value={stats.total}        color="var(--text-mid)" />
        <StatChip label="Open"         value={stats.Open || 0}    color="var(--red)"
          active={statFilter === 'Open'} onClick={() => setStatFilter(f => f === 'Open' ? 'All' : 'Open')} />
        <StatChip label="Acknowledged" value={stats.Acknowledged || 0} color="var(--amber)"
          active={statFilter === 'Acknowledged'} onClick={() => setStatFilter(f => f === 'Acknowledged' ? 'All' : 'Acknowledged')} />
        <StatChip label="Closed"       value={stats.Closed || 0}  color="var(--green)"
          active={statFilter === 'Closed'} onClick={() => setStatFilter(f => f === 'Closed' ? 'All' : 'Closed')} />
        <div style={{ width: 1, background: 'var(--border-subtle)', margin: '0 4px' }} />
        <StatChip label="Critical"     value={stats.CRITICAL || 0} color="var(--red)"
          active={sevFilter === 'CRITICAL'} onClick={() => setSevFilter(f => f === 'CRITICAL' ? 'All' : 'CRITICAL')} />
        <StatChip label="Red"          value={stats.RED || 0}      color="var(--orange)"
          active={sevFilter === 'RED'} onClick={() => setSevFilter(f => f === 'RED' ? 'All' : 'RED')} />
        <StatChip label="Yellow"       value={stats.YELLOW || 0}   color="var(--amber)"
          active={sevFilter === 'YELLOW'} onClick={() => setSevFilter(f => f === 'YELLOW' ? 'All' : 'YELLOW')} />
      </div>

      {/* ── Toolbar ─────────────────────────────────────────────────────── */}
      <div style={{ display: 'flex', gap: 10, alignItems: 'center', marginBottom: 14, flexWrap: 'wrap' }}>
        {/* Search */}
        <div style={{ position: 'relative', flex: '1 1 220px', minWidth: 180 }}>
          <span style={{
            position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)',
            color: 'var(--text-low)', pointerEvents: 'none', display: 'flex',
          }}><Search size={14} /></span>
          <input
            value={search} onChange={e => setSearch(e.target.value)}
            placeholder="Search IP, port, attack type…"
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

        {/* Severity pills */}
        <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap' }}>
          {['All','CRITICAL','RED','YELLOW'].map(s => (
            <Pill key={s} label={s}
              active={sevFilter === s}
              color={s === 'CRITICAL' ? 'var(--red)' : s === 'RED' ? 'var(--orange)' : s === 'YELLOW' ? 'var(--amber)' : 'var(--cyan)'}
              onClick={() => setSevFilter(s)}
            />
          ))}
        </div>

        {/* Status pills */}
        <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap' }}>
          {['All','Open','Acknowledged','Closed'].map(s => (
            <Pill key={s} label={s}
              active={statFilter === s}
              color={s === 'Open' ? 'var(--red)' : s === 'Acknowledged' ? 'var(--amber)' : s === 'Closed' ? 'var(--green)' : 'var(--cyan)'}
              onClick={() => setStatFilter(s)}
            />
          ))}
        </div>

        {/* Bulk actions */}
        {selected.size > 0 && (
          <div style={{ display: 'flex', gap: 6, marginLeft: 'auto', alignItems: 'center' }}>
            <span style={{ fontSize: 11.5, color: 'var(--text-mid)', whiteSpace: 'nowrap' }}>
              {selected.size} selected
            </span>
            <button className="btn" style={{ padding: '5px 12px', fontSize: 11.5, color: 'var(--amber)', borderColor: 'var(--amber)' }}
              onClick={() => bulkUpdate('Acknowledged')}>
              Acknowledge
            </button>
            <button className="btn" style={{ padding: '5px 12px', fontSize: 11.5, color: 'var(--green)', borderColor: 'var(--green)' }}
              onClick={() => bulkUpdate('Closed')}>
              Close
            </button>
            <button className="btn" style={{ padding: '5px 12px', fontSize: 11.5 }}
              onClick={() => setSelected(new Set())}>
              ✕
            </button>
          </div>
        )}

        <span style={{ fontSize: 11, color: 'var(--text-low)', marginLeft: selected.size > 0 ? 0 : 'auto', whiteSpace: 'nowrap' }}>
          {visible.length} / {alerts.length} alerts
        </span>
      </div>

      {/* ── Table ───────────────────────────────────────────────────────── */}
      <div className="card">
        <div className="tbl-scroll" style={{ maxHeight: '64vh' }}>
          <table className="tbl">
            <thead>
              <tr>
                <th style={{ width: 36, padding: '11px 8px 11px 14px' }}>
                  <input type="checkbox"
                    checked={visible.length > 0 && selected.size === visible.length}
                    onChange={toggleSelectAll}
                    style={{ cursor: 'pointer', accentColor: 'var(--cyan)' }}
                  />
                </th>
                <th style={{ width: 90 }}>ID</th>
                <SortTh label="Time"        col="timestamp"  style={{ width: 110 }} />
                <SortTh label="Attack Type" col="attackType" />
                <th>Source IP</th>
                <th style={{ width: 70 }}>Src Port</th>
                <th>Dest IP</th>
                <th style={{ width: 70 }}>Dst Port</th>
                <th style={{ width: 55 }}>Proto</th>
                <SortTh label="Severity"    col="severity"   style={{ width: 90 }} />
                <SortTh label="Risk"        col="riskScore"  style={{ width: 70 }} />
                <SortTh label="Status"      col="status"     style={{ width: 130 }} />
                <th style={{ width: 200 }}>Notes</th>
                <th style={{ width: 60 }}></th>
              </tr>
            </thead>
            <tbody>
              {visible.length === 0 && (
                <tr>
                  <td colSpan={14} style={{ textAlign: 'center', padding: '36px 0', color: 'var(--text-low)', fontFamily: 'var(--sans)' }}>
                    No alerts match the current filters
                  </td>
                </tr>
              )}
              {visible.map(alert => {
                const isOpen     = alert.status === 'Open';
                const isClosed   = alert.status === 'Closed';
                const isSelected = selected.has(alert.alertId);
                const isActive   = panelAlert?.alertId === alert.alertId;
                const ss = STATUS_STYLE[alert.status] || STATUS_STYLE.Open;

                return (
                  <tr key={alert.alertId}
                    onClick={() => { setPanelAlert(alert); setApproved(false); }}
                    style={{
                      ...rowStyle(alert),
                      ...rowLeftBorder(alert),
                      ...(isSelected ? { background: 'var(--cyan-soft)' } : {}),
                      ...(isActive   ? { outline: '2px solid var(--cyan)', outlineOffset: -2 } : {}),
                      opacity: isClosed ? 0.45 : 1,
                      cursor: 'pointer',
                    }}
                  >
                    {/* Checkbox */}
                    <td style={{ padding: '10px 8px 10px 14px' }} onClick={e => e.stopPropagation()}>
                      <input type="checkbox"
                        checked={isSelected}
                        onChange={e => toggleSelect(alert.alertId, e)}
                        style={{ cursor: 'pointer', accentColor: 'var(--cyan)' }}
                      />
                    </td>

                    {/* ID */}
                    <td style={{ color: 'var(--cyan)', fontWeight: 600, fontSize: 11 }}>
                      {alert.alertId}
                      {isOpen && (
                        <div style={{
                          width: 6, height: 6, borderRadius: '50%',
                          background: alert.severity === 'CRITICAL' ? 'var(--red)' : 'var(--amber)',
                          display: 'inline-block', marginLeft: 5,
                          animation: 'pulse-dot 2s ease-in-out infinite',
                        }} />
                      )}
                    </td>

                    {/* Time */}
                    <td style={{ color: 'var(--text-mid)', fontSize: 11 }}>
                      <div>{alert.timestamp?.slice(0, 10)}</div>
                      <div style={{ color: 'var(--text-low)', fontSize: 10.5 }}>
                        {timeAgo(alert.timestamp)}
                      </div>
                    </td>

                    {/* Attack type */}
                    <td style={{ fontWeight: 600, color: isOpen ? 'var(--text-high)' : 'var(--text-mid)' }}>
                      {alert.attackType}
                    </td>

                    {/* Source IP + Port */}
                    <td style={{ fontFamily: 'var(--mono)', fontSize: 12 }} onClick={e => e.stopPropagation()}>
                      <Link to={`/profiles/${encodeURIComponent(alert.sourceIP)}`} style={{ color: 'var(--green)', textDecoration: 'none' }}>{alert.sourceIP}</Link>
                    </td>
                    <td style={{ color: 'var(--text-mid)', fontFamily: 'var(--mono)', fontSize: 12 }}>{alert.sourcePort || '—'}</td>

                    {/* Dest IP + Port */}
                    <td style={{ fontFamily: 'var(--mono)', fontSize: 12 }} onClick={e => e.stopPropagation()}>
                      <Link to={`/profiles/${encodeURIComponent(alert.destIP)}`} style={{ color: 'var(--text-mid)', textDecoration: 'none' }}>{alert.destIP}</Link>
                    </td>
                    <td style={{ color: 'var(--text-low)', fontFamily: 'var(--mono)', fontSize: 12 }}>{alert.destPort || '—'}</td>

                    {/* Protocol */}
                    <td style={{ color: 'var(--text-low)', fontSize: 11 }}>{alert.protocol || '—'}</td>

                    {/* Severity badge */}
                    <td>
                      <span className={SEV_STYLE[alert.severity]?.badge || 'badge badge-yellow'}>
                        {alert.severity}
                      </span>
                    </td>

                    {/* Risk */}
                    <td style={{
                      color: alert.riskScore > 0.75 ? 'var(--red)'
                           : alert.riskScore > 0.5  ? 'var(--orange)'
                           : 'var(--text-high)',
                      fontWeight: alert.riskScore > 0.5 ? 700 : 400,
                    }}>
                      {alert.riskScore.toFixed(3)}
                    </td>

                    {/* Status dropdown */}
                    <td onClick={e => e.stopPropagation()}>
                      <select
                        className="sel"
                        value={alert.status}
                        onChange={e => updateAlertStatus(alert, e.target.value)}
                        style={{ borderColor: ss.color, color: ss.color, background: ss.bg }}
                      >
                        <option value="Open">Open</option>
                        <option value="Acknowledged">Acknowledged</option>
                        <option value="Closed">Closed</option>
                      </select>
                    </td>

                    {/* Notes */}
                    <td onClick={e => e.stopPropagation()}>
                      <textarea
                        className="notes-field"
                        rows={1}
                        value={alert.notes}
                        placeholder={isOpen ? 'Add notes…' : ''}
                        onChange={e => updateAlert(alert.alertId, 'notes', e.target.value)}
                      />
                    </td>

                    {/* Save */}
                    <td onClick={e => e.stopPropagation()}>
                      <button
                        className={`btn-save ${saved[alert.alertId] ? 'btn-saved' : ''}`}
                        onClick={() => saveAlert(alert)}
                        disabled={saving[alert.alertId]}
                      >
                        {saving[alert.alertId] ? '…' : saved[alert.alertId] ? '✓' : 'Save'}
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* ── Legend ──────────────────────────────────────────────────────── */}
      <div style={{
        display: 'flex', gap: 20, marginTop: 12,
        fontSize: 11, color: 'var(--text-low)', flexWrap: 'wrap',
      }}>
        <span>● Pulsing dot = unacknowledged alert</span>
        <span>Click any row to view full packet details</span>
        <span style={{ borderLeft: '3px solid var(--red)',    paddingLeft: 6 }}>Critical — requires immediate action</span>
        <span style={{ borderLeft: '3px solid var(--orange)', paddingLeft: 6 }}>Red — high priority</span>
        <span style={{ borderLeft: '3px solid var(--amber)',  paddingLeft: 6 }}>Yellow — investigate when possible</span>
        <span style={{ opacity: 0.45 }}>Dimmed rows = Closed</span>
      </div>
    </div>
  );
}
