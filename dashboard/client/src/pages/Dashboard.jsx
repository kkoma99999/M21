import { useState, useEffect, useCallback } from 'react';
import { Zap, ShieldAlert, Cpu, AlertTriangle } from 'lucide-react';
import { apiFetch } from '../utils/api.js';
import { POLL } from '../utils/constants.js';
import { API } from '../utils/endpoints.js';
import MetricCard    from '../components/MetricCard.jsx';
import TrafficChart  from '../components/TrafficChart.jsx';
import SystemHealth  from '../components/SystemHealth.jsx';
import ThreatDonut   from '../components/ThreatDonut.jsx';
import SeverityBar   from '../components/SeverityBar.jsx';
import AlertsTable   from '../components/AlertsTable.jsx';

const METRICS_CARDS = [
  { key: 'packetsPerSec', label: 'Packets / sec',   color: 'green',  icon: Zap,           unit: '' },
  { key: 'attackCount',   label: 'Detected Attacks', color: 'red',   icon: ShieldAlert,   unit: '' },
  { key: 'cpu',           label: 'CPU Usage',        color: 'amber', icon: Cpu,           unit: '%' },
  { key: 'criticalCount', label: 'Critical Alerts',  color: 'red',   icon: AlertTriangle, unit: '' },
];

async function fetchAll() {
  return apiFetch(API.dashboard).then(r => r.json());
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

// ── Main dashboard ────────────────────────────────────────────────────────────
export default function Dashboard() {
  const [data, setData]           = useState(null);
  const [lastUpdated, setUpdated] = useState(null);

  const refresh = useCallback(async () => {
    try {
      const result = await fetchAll();
      setData(result);
    } catch (e) {
      console.error('Fetch error', e);
    }
  }, []);

  useEffect(() => {
    (async () => {
      try {
        const result = await fetchAll();
        if (!result.streaming) {
          await apiFetch('/api/start', { method: 'POST' });
        }
      } catch (e) {
        console.error(e);
      }
      refresh();
    })();
    const id = setInterval(() => {
      refresh().then(() => setUpdated(new Date()));
    }, POLL.dashboard);
    return () => clearInterval(id);
  }, [refresh]);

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
