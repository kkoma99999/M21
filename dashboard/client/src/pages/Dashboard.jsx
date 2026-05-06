import { useState, useEffect, useCallback } from 'react';
import { apiFetch } from '../utils/api.js';
import MetricCard    from '../components/MetricCard.jsx';
import TrafficChart  from '../components/TrafficChart.jsx';
import SystemHealth  from '../components/SystemHealth.jsx';
import ThreatDonut   from '../components/ThreatDonut.jsx';
import SeverityBar   from '../components/SeverityBar.jsx';
import AlertsTable   from '../components/AlertsTable.jsx';

const REFRESH_MS = 3000;

const METRICS_CARDS = [
  { key: 'packetsPerSec', label: 'Packets / sec',   color: 'green',  icon: '⚡', unit: '' },
  { key: 'attackCount',   label: 'Detected Attacks', color: 'red',   icon: '🛡️', unit: '' },
  { key: 'cpu',           label: 'CPU Usage',        color: 'amber', icon: '💻', unit: '%' },
  { key: 'criticalCount', label: 'Critical Alerts',  color: 'red',   icon: '🚨', unit: '' },
];

async function fetchAll() {
  return apiFetch('/api/dashboard').then(r => r.json());
}

function SectionDivider({ num, label }) {
  return (
    <div className="section-div">
      <span className="section-div-num">{num}</span>
      <span className="section-div-label">{label}</span>
      <span className="section-div-line" />
    </div>
  );
}

// ── Launch screen ─────────────────────────────────────────────────────────────
function LaunchScreen({ onStart, starting }) {
  return (
    <div style={{
      display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
      minHeight: 'calc(100vh - 64px)', gap: 36, textAlign: 'center',
      padding: '40px 24px',
    }}>
      {/* Status indicator */}
      <div style={{ animation: 'fade-up 0.4s ease both' }}>
        <div style={{
          fontFamily: 'var(--mono)', fontSize: 10, fontWeight: 600,
          color: 'var(--green)', letterSpacing: '0.18em', textTransform: 'uppercase',
          display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8,
          marginBottom: 28,
        }}>
          <span className="live-dot" />
          SYSTEM READY — AWAITING OPERATOR INPUT
        </div>

        <div style={{
          fontFamily: 'var(--condensed)',
          fontSize: 44, fontWeight: 800, letterSpacing: '0.04em',
          color: 'var(--text-high)', lineHeight: 1.1, marginBottom: 12,
          textTransform: 'uppercase',
        }}>
          SMEs Security<br />
          <span style={{ color: 'var(--green)' }}>Operations Center</span>
        </div>
        <div style={{
          fontFamily: 'var(--mono)',
          fontSize: 12, color: 'var(--text-mid)', maxWidth: 460, lineHeight: 1.7,
        }}>
          Real-time network threat detection and analysis.{' '}
          <span style={{ color: 'var(--green)' }}>Initialize monitoring</span> to begin streaming 50,000 chronological network events.
        </div>
      </div>

      {/* Capability grid */}
      <div style={{
        display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)',
        gap: 1, background: 'var(--border)',
        border: '1px solid var(--border)',
        animation: 'fade-up 0.4s 0.1s ease both', opacity: 0,
        maxWidth: 760, width: '100%',
      }}>
        {[
          { tag: '01', label: 'Traffic Analysis',   sub: 'Packets/sec in real-time'    },
          { tag: '02', label: 'Threat Detection',   sub: 'Attack type classification'   },
          { tag: '03', label: 'Alert Triage',       sub: 'Incident response workflow'   },
          { tag: '04', label: 'Severity Mapping',   sub: 'CRITICAL → NORMAL grading'   },
        ].map((c) => (
          <div key={c.tag} style={{
            background: 'var(--bg-card)',
            padding: '16px 18px', textAlign: 'left',
            borderLeft: '2px solid var(--border-strong)',
          }}>
            <div style={{
              fontFamily: 'var(--mono)', fontSize: 9, fontWeight: 600,
              color: 'var(--green)', letterSpacing: '0.14em', marginBottom: 8,
            }}>
              {c.tag}
            </div>
            <div style={{
              fontFamily: 'var(--condensed)', fontSize: 13, fontWeight: 800,
              color: 'var(--text-high)', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 4,
            }}>
              {c.label}
            </div>
            <div style={{ fontFamily: 'var(--mono)', fontSize: 10.5, color: 'var(--text-mid)' }}>
              {c.sub}
            </div>
          </div>
        ))}
      </div>

      {/* Start button */}
      <div style={{ animation: 'fade-up 0.4s 0.2s ease both', opacity: 0 }}>
        <button
          onClick={onStart}
          disabled={starting}
          style={{
            padding: '14px 52px', borderRadius: '2px',
            background: starting ? 'var(--bg-elevated)' : 'var(--green)',
            border: starting ? '1px solid var(--border)' : 'none',
            color: starting ? 'var(--text-mid)' : '#020904',
            fontFamily: 'var(--condensed)',
            fontSize: 15, fontWeight: 800, letterSpacing: '0.16em',
            textTransform: 'uppercase',
            cursor: starting ? 'not-allowed' : 'pointer',
            boxShadow: starting ? 'none' : 'var(--green-glow)',
            transition: 'all 0.2s ease',
            display: 'flex', alignItems: 'center', gap: 10,
          }}
        >
          {starting ? (
            <><div className="spinner" style={{ width: 16, height: 16, borderTopColor: 'var(--green)' }} />Initializing…</>
          ) : (
            <>▶ Initialize Monitoring</>
          )}
        </button>
        <div style={{ fontFamily: 'var(--mono)', fontSize: 10, color: 'var(--text-low)', marginTop: 10, letterSpacing: '0.07em' }}>
          streams 50,000 network flow records in chronological order
        </div>
      </div>
    </div>
  );
}

// ── Main dashboard ────────────────────────────────────────────────────────────
export default function Dashboard() {
  const [data, setData]           = useState(null);
  const [streaming, setStreaming] = useState(false);
  const [starting, setStarting]   = useState(false);
  const [lastUpdated, setUpdated] = useState(null);

  const refresh = useCallback(async () => {
    try {
      const result = await fetchAll();
      setData(result);
      if (result.streaming) setStreaming(true);
    } catch (e) {
      console.error('Fetch error', e);
    }
  }, []);

  useEffect(() => {
    refresh();
    const id = setInterval(() => {
      refresh().then(() => setUpdated(new Date()));
    }, REFRESH_MS);
    return () => clearInterval(id);
  }, [refresh]);

  async function handleStart() {
    setStarting(true);
    try {
      await apiFetch('/api/start', { method: 'POST' });
      await refresh();
      setStreaming(true);
    } catch (e) {
      console.error(e);
    }
    setStarting(false);
  }

  if (!streaming) {
    return <LaunchScreen onStart={handleStart} starting={starting} />;
  }

  if (!data) {
    return <div className="loading"><div className="spinner" />LOADING TELEMETRY…</div>;
  }

  const { metrics, traffic, threats, severity, alerts, progress } = data;

  return (
    <div className="dashboard">

      <SectionDivider num="01" label="Network Telemetry" />

      <div className="metrics-grid">
        {METRICS_CARDS.map(({ key, label, color, icon, unit }) => (
          <MetricCard key={key} label={label} value={metrics[key]} unit={unit} color={color} icon={icon} />
        ))}
      </div>

      <div className="main-grid">
        <TrafficChart data={traffic} />
        <SystemHealth metrics={metrics} />
      </div>

      <SectionDivider num="02" label="Threat Intelligence" />

      <div className="charts-grid">
        <ThreatDonut data={threats} />
        <SeverityBar data={severity} />
      </div>

      <SectionDivider num="03" label="Active Alerts" />

      <AlertsTable data={alerts} />

      <div className="footer">
        {lastUpdated && (
          <>
            LAST SYNC: {lastUpdated.toLocaleTimeString()}
            {progress && (
              <span style={{ marginLeft: 20, color: 'var(--text-low)' }}>
                {progress.seen.toLocaleString()} / {progress.total.toLocaleString()} events replayed
              </span>
            )}
          </>
        )}
      </div>
    </div>
  );
}
