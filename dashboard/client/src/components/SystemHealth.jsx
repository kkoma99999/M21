function HealthBar({ label, value, accentOk, accentHigh }) {
  const high   = value > 80;
  const accent = high ? accentHigh : accentOk;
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
            background: high
              ? `linear-gradient(90deg, var(--red) 0%, #ff5252 100%)`
              : `linear-gradient(90deg, ${accent}99, ${accent})`,
            boxShadow: high ? 'var(--red-glow)' : undefined,
          }}
        />
      </div>
    </div>
  );
}

export default function SystemHealth({ metrics }) {
  const { cpu, ram, riskVal } = metrics;
  const riskHigh = riskVal > 0.6;

  return (
    <div className="card">
      <div className="card-head">
        <span className="card-title">System Health</span>
        <span style={{ fontFamily: 'var(--mono)', fontSize: 9.5, color: 'var(--text-low)', letterSpacing: '0.10em' }}>
          RESOURCE STATUS
        </span>
      </div>
      <div className="card-body health-panel">
        <HealthBar
          label="CPU Utilization"
          value={cpu}
          accentOk="var(--green)"
          accentHigh="var(--red)"
        />
        <HealthBar
          label="RAM Utilization"
          value={ram}
          accentOk="var(--cyan)"
          accentHigh="var(--red)"
        />

        <div
          className="risk-box"
          style={{
            '--risk-accent': riskHigh ? 'var(--red)' : 'var(--green)',
            borderColor: riskHigh ? 'rgba(255,23,68,.28)' : 'var(--border)',
            boxShadow: riskHigh ? 'var(--red-glow)' : undefined,
          }}
        >
          <div className="risk-value" style={{ color: riskHigh ? 'var(--red)' : 'var(--green)' }}>
            {riskVal.toFixed(3)}
          </div>
          <div className="risk-label">Threat Probability Index</div>
        </div>
      </div>
    </div>
  );
}
