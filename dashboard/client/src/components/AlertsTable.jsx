import { Link, useNavigate } from 'react-router-dom';

const SEV_CLASS = {
  CRITICAL: 'badge badge-critical',
  RED:      'badge badge-red',
  YELLOW:   'badge badge-yellow',
  NORMAL:   'badge badge-normal',
};

function RiskCell({ value }) {
  const high = value > 0.6;
  return (
    <span style={{
      fontFamily: 'var(--mono)',
      color: value > 0.75 ? 'var(--red)' : high ? 'var(--orange)' : 'var(--text-high)',
      fontWeight: high ? 600 : 400,
    }}>
      {value.toFixed(3)}
    </span>
  );
}

function IPLink({ ip }) {
  if (!ip) return '—';
  return (
    <Link to={`/profiles/${encodeURIComponent(ip)}`} style={{ color: 'var(--text-high)', textDecoration: 'none' }}
      title={`View profile for ${ip}`}>
      {ip}
    </Link>
  );
}

export default function AlertsTable({ data }) {
  return (
    <div className="card">
      <div className="card-head">
        <span className="card-title">Recent Security Alerts</span>
        <Link to="/alerts" className="btn" style={{ padding: '4px 10px', fontSize: 11 }}>
          Investigation Log →
        </Link>
      </div>
      <div className="tbl-scroll">
        <table className="tbl">
          <thead>
            <tr>
              <th>Timestamp</th>
              <th>Attack Type</th>
              <th>Source IP</th>
              <th style={{ width: 70 }}>Src Port</th>
              <th>Dest IP</th>
              <th style={{ width: 70 }}>Dst Port</th>
              <th>Severity</th>
              <th>Risk</th>
              <th>Explanation</th>
            </tr>
          </thead>
          <tbody>
            {data.length === 0 ? (
              <tr>
                <td colSpan={9} style={{ textAlign: 'center', color: 'var(--text-low)', fontFamily: 'var(--mono)', padding: '28px 0', fontSize: 11, letterSpacing: '0.08em' }}>
                  NO ALERTS IN CURRENT WINDOW
                </td>
              </tr>
            ) : data.map((a, i) => (
              <tr key={i}>
                <td style={{ color: 'var(--text-mid)', fontSize: 11 }}>{a.timestamp}</td>
                <td style={{ color: 'var(--green)', fontWeight: 600, fontFamily: 'var(--condensed)', fontSize: 12.5, letterSpacing: '0.04em', textTransform: 'uppercase' }}>
                  {a.attackType}
                </td>
                <td><IPLink ip={a.sourceIP} /></td>
                <td style={{ color: 'var(--text-mid)' }}>{a.sourcePort || '—'}</td>
                <td><IPLink ip={a.destIP} /></td>
                <td style={{ color: 'var(--text-low)' }}>{a.destPort || '—'}</td>
                <td>
                  <span className={SEV_CLASS[a.severity] || 'badge badge-normal'}>
                    {a.severity}
                  </span>
                </td>
                <td><RiskCell value={a.riskScore} /></td>
                <td className="cell-explain">{a.explanation}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
