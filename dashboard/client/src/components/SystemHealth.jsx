import { useState, useEffect } from 'react';
import { apiFetch } from '../utils/api.js';

function HealthBar({ label, value, accentOk, accentHigh }) {
  const high     = value > 80;
  const accent   = high ? accentHigh : accentOk;
  const pctColor = high ? 'var(--red)' : accent;

  return (
    <div>
      <div className="hm-row">
        <span className="hm-label">{label}</span>
        <span className="hm-pct" style={{ color: pctColor }}>{value}%</span>
      </div>
      <div className="hm-track">
        <div
          className="hm-fill"
          style={{
            width: `${Math.min(value, 100)}%`,
            background: high ? 'var(--red)' : accent,
            opacity: high ? 1 : 0.8,
            boxShadow: high ? 'var(--red-glow)' : undefined,
          }}
        />
      </div>
    </div>
  );
}

function InfoRow({ label, value }) {
  return (
    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', padding: '3px 0' }}>
      <span style={{ fontFamily: 'var(--condensed)', fontSize: 10.5, fontWeight: 600, color: 'var(--text-low)', textTransform: 'uppercase', letterSpacing: '0.07em' }}>
        {label}
      </span>
      <span style={{ fontFamily: 'var(--mono)', fontSize: 11, color: 'var(--text-mid)' }}>
        {value}
      </span>
    </div>
  );
}

export default function SystemHealth({ metrics }) {
  const { cpu, ram } = metrics;
  const [info, setInfo] = useState(null);

  useEffect(() => {
    apiFetch('/api/system/info')
      .then(r => r.json())
      .then(setInfo)
      .catch(() => {});
  }, []);

  return (
    <div className="card">
      <div className="card-head">
        <span className="card-title">System Health</span>
        <span style={{ fontFamily: 'var(--mono)', fontSize: 9.5, color: 'var(--text-low)', letterSpacing: '0.10em' }}>
          RESOURCE STATUS
        </span>
      </div>
      <div className="card-body health-panel">
        <HealthBar label="CPU Utilization" value={cpu} accentOk="var(--green)"  accentHigh="var(--red)" />
        <HealthBar label="RAM Utilization" value={ram} accentOk="var(--cyan)"   accentHigh="var(--red)" />

        {info && (
          <div style={{ borderTop: '1px solid var(--border-subtle)', paddingTop: 14, display: 'flex', flexDirection: 'column', gap: 2 }}>
            <div style={{ fontFamily: 'var(--mono)', fontSize: 9, fontWeight: 700, color: 'var(--text-low)', letterSpacing: '0.14em', textTransform: 'uppercase', marginBottom: 6 }}>
              Hardware
            </div>

            <div style={{ marginBottom: 8 }}>
              <div style={{ fontFamily: 'var(--mono)', fontSize: 9, color: 'var(--green)', letterSpacing: '0.10em', textTransform: 'uppercase', marginBottom: 3 }}>CPU</div>
              <InfoRow label="Model"  value={info.cpu.model} />
            </div>

            <div>
              <div style={{ fontFamily: 'var(--mono)', fontSize: 9, color: 'var(--cyan)', letterSpacing: '0.10em', textTransform: 'uppercase', marginBottom: 3 }}>RAM</div>
              <InfoRow label="Total"  value={`${info.ram.totalGB} GB`} />
              <InfoRow label="Used"   value={`${info.ram.usedGB} GB`} />
              <InfoRow label="Free"   value={`${info.ram.freeGB} GB`} />
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
