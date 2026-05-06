import { useState, useEffect } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import {
  BarChart, Bar, Cell, XAxis, YAxis, Tooltip, ResponsiveContainer,
} from 'recharts';
import { apiFetch } from '../utils/api.js';

const HOUR_LABELS = ['00','01','02','03','04','05','06','07','08','09','10','11','12','13','14','15','16','17','18','19','20','21','22','23'];
const DAY_LABELS  = ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];
const SEV_COLOR   = { CRITICAL: 'var(--red)', RED: 'var(--orange)', YELLOW: 'var(--amber)', NORMAL: 'var(--green)' };

function StatBox({ label, value, sub }) {
  return (
    <div style={{
      background: 'var(--bg-elevated)', border: '1px solid var(--border)',
      borderLeft: '3px solid var(--green)', padding: '14px 18px', flex: 1,
    }}>
      <div style={{ fontFamily: 'var(--mono)', fontSize: 9, fontWeight: 600, letterSpacing: '0.14em', color: 'var(--text-low)', textTransform: 'uppercase', marginBottom: 6 }}>
        {label}
      </div>
      <div style={{ fontFamily: 'var(--mono)', fontSize: 22, fontWeight: 700, color: 'var(--green)', lineHeight: 1 }}>
        {value}
      </div>
      {sub && <div style={{ fontFamily: 'var(--mono)', fontSize: 10, color: 'var(--text-mid)', marginTop: 4 }}>{sub}</div>}
    </div>
  );
}

function SectionHead({ label }) {
  return (
    <div style={{
      fontFamily: 'var(--mono)', fontSize: 10, fontWeight: 600, letterSpacing: '0.14em',
      color: 'var(--text-low)', textTransform: 'uppercase', borderBottom: '1px solid var(--border)',
      paddingBottom: 8, marginBottom: 16,
    }}>
      {label}
    </div>
  );
}

const CustomTooltip = ({ active, payload, label }) => {
  if (!active || !payload?.length) return null;
  return (
    <div style={{ background: 'var(--bg-card)', border: '1px solid var(--border-strong)', padding: '8px 12px', fontFamily: 'var(--mono)', fontSize: 11 }}>
      <div style={{ color: 'var(--text-mid)', marginBottom: 2 }}>{label}</div>
      <div style={{ color: 'var(--green)' }}>{payload[0].value} sessions</div>
    </div>
  );
};

function ProfileBrowser() {
  const [ips,     setIPs]     = useState([]);
  const [loading, setLoading] = useState(true);
  const [search,  setSearch]  = useState('');
  const [input,   setInput]   = useState('');
  const navigate = useNavigate();

  useEffect(() => {
    apiFetch('/api/profiles/summary')
      .then(r => r.json())
      .then(setIPs)
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  const filtered = ips.filter(r => !search || r.ip.includes(search));

  return (
    <div className="dashboard">
      <div className="section-div">
        <span className="section-div-label">IP / Device Profiles</span>
        <span className="section-div-line" />
      </div>

      <div className="card" style={{ marginBottom: 20 }}>
        <div className="card-head">
          <span className="card-title">Lookup Profile by IP</span>
        </div>
        <div style={{ display: 'flex', gap: 10 }}>
          <input
            style={{
              flex: 1, background: 'var(--bg-elevated)', border: '1px solid var(--border)',
              color: 'var(--text-high)', fontFamily: 'var(--mono)', fontSize: 12,
              padding: '8px 12px', outline: 'none',
            }}
            placeholder="e.g. 46.17.193.166"
            value={input}
            onChange={e => setInput(e.target.value)}
            onKeyDown={e => e.key === 'Enter' && input && navigate(`/profiles/${encodeURIComponent(input)}`)}
          />
          <button className="btn" style={{ padding: '8px 20px', fontSize: 12 }}
            onClick={() => input && navigate(`/profiles/${encodeURIComponent(input)}`)}>
            ▶ View Profile
          </button>
        </div>
      </div>

      <div className="card">
        <div className="card-head">
          <span className="card-title">Top Active IPs</span>
          <input
            style={{
              background: 'var(--bg-elevated)', border: '1px solid var(--border)',
              color: 'var(--text-high)', fontFamily: 'var(--mono)', fontSize: 11,
              padding: '5px 10px', outline: 'none', width: 160,
            }}
            placeholder="Filter IPs…"
            value={search}
            onChange={e => setSearch(e.target.value)}
          />
        </div>
        {loading ? (
          <div style={{ padding: 40, textAlign: 'center' }}><div className="spinner" style={{ margin: '0 auto' }} /></div>
        ) : (
          <div className="tbl-scroll">
            <table className="tbl">
              <thead>
                <tr><th>IP Address</th><th>Sessions Recorded</th><th style={{ width: 100 }}>Action</th></tr>
              </thead>
              <tbody>
                {filtered.map((row, i) => (
                  <tr key={i}>
                    <td style={{ fontFamily: 'var(--mono)', color: 'var(--green)', fontWeight: 600 }}>{row.ip}</td>
                    <td style={{ fontFamily: 'var(--mono)', color: 'var(--text-mid)' }}>{row.sessions.toLocaleString()}</td>
                    <td>
                      <Link to={`/profiles/${encodeURIComponent(row.ip)}`} className="btn" style={{ padding: '3px 10px', fontSize: 10 }}>
                        View →
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

export default function UserProfile() {
  const { ip }         = useParams();
  const navigate       = useNavigate();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError]     = useState('');
  const [selectedDay, setSelectedDay] = useState(0); // 0 = Sunday

  useEffect(() => {
    if (!ip) return;
    setLoading(true);
    setData(null);
    setError('');
    apiFetch(`/api/profiles/ip/${encodeURIComponent(ip)}`)
      .then(res => { if (!res.ok) throw new Error('Profile not found'); return res.json(); })
      .then(setData)
      .catch(e => setError(e.message))
      .finally(() => setLoading(false));
  }, [ip]);

  if (!ip) return <ProfileBrowser />;

  if (loading) return <div className="loading"><div className="spinner" />LOADING PROFILE…</div>;
  if (error)   return <div className="dashboard"><div style={{ color: 'var(--red)', fontFamily: 'var(--mono)', padding: 20 }}>ERR: {error}</div></div>;

  // Build full 24-hour chart data (fill gaps with 0)
  const hourMap = {};
  data.hourly.forEach(h => { hourMap[h.hour] = h.count; });
  const hourData = HOUR_LABELS.map((label, i) => ({
    label: `${label}h`,
    count: hourMap[i] || 0,
  }));

  const dayMap = {};
  data.daily.forEach(d => { dayMap[d.day] = d.count; });
  const dayData = DAY_LABELS.map((label, i) => ({ label, count: dayMap[i] || 0 }));

  const radarData = dayData.map(d => ({ subject: d.label, value: d.count }));

  return (
    <div className="dashboard">
      {/* Header */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 16, marginBottom: 24 }}>
        <button
          onClick={() => navigate(-1)}
          style={{ background: 'none', border: '1px solid var(--border)', color: 'var(--text-mid)', fontFamily: 'var(--condensed)', fontSize: 12, fontWeight: 700, padding: '5px 12px', cursor: 'pointer', letterSpacing: '0.06em' }}
        >
          ← Back
        </button>
        <div>
          <div style={{ fontFamily: 'var(--mono)', fontSize: 10, color: 'var(--green)', letterSpacing: '0.14em', textTransform: 'uppercase', marginBottom: 2 }}>
            IP PROFILE
          </div>
          <div style={{ fontFamily: 'var(--condensed)', fontSize: 22, fontWeight: 800, letterSpacing: '0.04em', color: 'var(--text-high)', textTransform: 'uppercase' }}>
            {ip}
          </div>
        </div>
      </div>

      {/* Summary stats */}
      <div style={{ display: 'flex', gap: 1, marginBottom: 24 }}>
        <StatBox label="Total Sessions"    value={data.summary.totalSessions.toLocaleString()} />
        <StatBox label="Primary Country"   value={data.summary.primaryCountry} />
        <StatBox label="Alerts"            value={data.recentAlerts.length} sub="recent anomalies" />
      </div>

      {/* Hourly activity */}
      <div className="card" style={{ marginBottom: 16 }}>
        <SectionHead label="Hourly Activity Pattern — 24h Baseline" />
        <div style={{ height: 160 }}>
          <ResponsiveContainer>
            <BarChart data={hourData} margin={{ top: 0, right: 0, bottom: 0, left: -30 }}>
              <XAxis dataKey="label" tick={{ fontFamily: 'var(--mono)', fontSize: 9, fill: 'var(--text-low)' }} axisLine={false} tickLine={false} />
              <YAxis tick={{ fontFamily: 'var(--mono)', fontSize: 9, fill: 'var(--text-low)' }} axisLine={false} tickLine={false} />
              <Tooltip content={<CustomTooltip />} />
              <Bar dataKey="count" radius={0} fill="var(--green)" opacity={0.7}
                label={false}
              />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16, marginBottom: 16 }}>
        {/* Day of week */}
        <div className="card">
          <SectionHead label="Day-of-Week Distribution" />
          <div style={{ height: 140 }}>
            <ResponsiveContainer>
              <BarChart
                data={dayData}
                margin={{ top: 0, right: 0, bottom: 0, left: -30 }}
                onClick={e => { if (e?.activeTooltipIndex != null) setSelectedDay(e.activeTooltipIndex); }}
                style={{ cursor: 'pointer' }}
              >
                <XAxis dataKey="label" tick={{ fontFamily: 'var(--mono)', fontSize: 9, fill: 'var(--text-low)' }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fontFamily: 'var(--mono)', fontSize: 9, fill: 'var(--text-low)' }} axisLine={false} tickLine={false} />
                <Tooltip content={<CustomTooltip />} />
                <Bar dataKey="count" radius={0}
                  fill="var(--green)"
                  opacity={0.65}
                  label={false}
                >
                  {dayData.map((_, i) => (
                    <Cell
                      key={i}
                      fill={i === selectedDay ? 'var(--green)' : 'var(--green)'}
                      opacity={i === selectedDay ? 1 : 0.35}
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
          <div style={{ fontFamily: 'var(--mono)', fontSize: 10, color: 'var(--text-low)', marginTop: 6 }}>
            Click a day to see its hourly breakdown below
          </div>
        </div>

        {/* Country distribution */}
        <div className="card">
          <SectionHead label="Origin Countries" />
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            {data.countries.length === 0 ? (
              <div style={{ fontFamily: 'var(--mono)', fontSize: 11, color: 'var(--text-low)' }}>No country data</div>
            ) : data.countries.map((c, i) => {
              const max  = data.countries[0].count;
              const pct  = max ? Math.round(c.count / max * 100) : 0;
              return (
                <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <span style={{ fontFamily: 'var(--mono)', fontSize: 11, width: 36, color: i === 0 ? 'var(--green)' : 'var(--text-high)', fontWeight: i === 0 ? 700 : 400 }}>
                    {c.country}
                  </span>
                  <div style={{ flex: 1, height: 8, background: 'var(--bg-elevated)' }}>
                    <div style={{ width: `${pct}%`, height: '100%', background: i === 0 ? 'var(--green)' : 'var(--border-strong)' }} />
                  </div>
                  <span style={{ fontFamily: 'var(--mono)', fontSize: 10, color: 'var(--text-low)', width: 36, textAlign: 'right' }}>
                    {c.count}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Hourly breakdown for selected day */}
      {(() => {
        const dayHourMap = data.hourlyByDay?.[selectedDay] || {};
        const dayHourData = HOUR_LABELS.map((label, i) => ({
          label: `${label}h`,
          count: dayHourMap[i] || 0,
        }));
        const total = dayHourData.reduce((s, h) => s + h.count, 0);
        return (
          <div className="card" style={{ marginBottom: 16 }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 }}>
              <SectionHead label={`Hourly Activity — ${DAY_LABELS[selectedDay]}`} />
              <div style={{ display: 'flex', gap: 6, marginTop: -14 }}>
                {DAY_LABELS.map((d, i) => (
                  <button key={i} onClick={() => setSelectedDay(i)} style={{
                    fontFamily: 'var(--mono)', fontSize: 10, fontWeight: 700,
                    padding: '3px 8px', cursor: 'pointer',
                    background: i === selectedDay ? 'var(--green)' : 'var(--bg-elevated)',
                    color: i === selectedDay ? '#020904' : 'var(--text-mid)',
                    border: `1px solid ${i === selectedDay ? 'var(--green)' : 'var(--border)'}`,
                    letterSpacing: '0.06em',
                  }}>{d}</button>
                ))}
              </div>
            </div>
            <div style={{ height: 150 }}>
              <ResponsiveContainer>
                <BarChart data={dayHourData} margin={{ top: 0, right: 0, bottom: 0, left: -30 }}>
                  <XAxis dataKey="label" tick={{ fontFamily: 'var(--mono)', fontSize: 9, fill: 'var(--text-low)' }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fontFamily: 'var(--mono)', fontSize: 9, fill: 'var(--text-low)' }} axisLine={false} tickLine={false} />
                  <Tooltip content={<CustomTooltip />} />
                  <Bar dataKey="count" radius={0} fill="var(--green)" opacity={0.75} label={false} />
                </BarChart>
              </ResponsiveContainer>
            </div>
            <div style={{ marginTop: 8, fontFamily: 'var(--mono)', fontSize: 10, color: 'var(--text-low)', textAlign: 'right' }}>
              {total} flows on {DAY_LABELS[selectedDay]}s
            </div>
          </div>
        );
      })()}

      {/* Approved Behaviors (UFR8) */}
      {data.approvedBehaviors && data.approvedBehaviors.length > 0 && (
        <div className="card" style={{ marginBottom: 16 }}>
          <SectionHead label="Approved Normal Behaviors" />
          <div className="tbl-scroll">
            <table className="tbl">
              <thead>
                <tr><th>Hour</th><th>Day</th><th>Country</th><th>Approved By</th><th>Date</th></tr>
              </thead>
              <tbody>
                {data.approvedBehaviors.map((b, i) => (
                  <tr key={i}>
                    <td style={{ fontFamily: 'var(--mono)', color: 'var(--green)' }}>
                      {b.hour != null ? `${String(b.hour).padStart(2,'0')}:00` : '—'}
                    </td>
                    <td style={{ fontFamily: 'var(--mono)', fontSize: 11 }}>{DAY_LABELS[b.day_of_week] || '—'}</td>
                    <td style={{ fontFamily: 'var(--mono)', fontSize: 11 }}>{b.country || '—'}</td>
                    <td style={{ fontFamily: 'var(--condensed)', fontWeight: 700, fontSize: 12, textTransform: 'uppercase', letterSpacing: '0.04em' }}>{b.approved_by}</td>
                    <td style={{ fontSize: 11, color: 'var(--text-low)' }}>{b.created_at?.slice(0, 10)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Recent alerts */}
      <div className="card">
        <SectionHead label="Recent Anomalies" />
        {data.recentAlerts.length === 0 ? (
          <div style={{ fontFamily: 'var(--mono)', fontSize: 11, color: 'var(--text-low)', padding: '12px 0' }}>
            No anomalies recorded for this IP
          </div>
        ) : (
          <div className="tbl-scroll">
            <table className="tbl">
              <thead>
                <tr>
                  <th>Timestamp</th>
                  <th>Attack Type</th>
                  <th>Severity</th>
                  <th>Risk</th>
                  <th>Country</th>
                  <th>Hour</th>
                  <th>Explanation</th>
                </tr>
              </thead>
              <tbody>
                {data.recentAlerts.map((a, i) => (
                  <tr key={i}>
                    <td style={{ fontSize: 11, color: 'var(--text-mid)' }}>{a.timestamp}</td>
                    <td style={{ color: 'var(--green)', fontWeight: 600, fontFamily: 'var(--condensed)', fontSize: 12.5, letterSpacing: '0.04em', textTransform: 'uppercase' }}>
                      {a.attackType}
                    </td>
                    <td>
                      <span style={{ fontFamily: 'var(--mono)', fontSize: 10, fontWeight: 700, color: SEV_COLOR[a.severity] || 'var(--text-mid)', letterSpacing: '0.08em' }}>
                        {a.severity}
                      </span>
                    </td>
                    <td style={{ fontFamily: 'var(--mono)', color: a.riskScore > 0.75 ? 'var(--red)' : a.riskScore > 0.5 ? 'var(--amber)' : 'var(--text-high)' }}>
                      {a.riskScore.toFixed(3)}
                    </td>
                    <td style={{ fontFamily: 'var(--mono)', fontSize: 11 }}>{a.country || '—'}</td>
                    <td style={{ fontFamily: 'var(--mono)', fontSize: 11, color: 'var(--text-mid)' }}>
                      {a.hour != null ? `${String(a.hour).padStart(2,'0')}:00` : '—'}
                    </td>
                    <td className="cell-explain">{a.explanation}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
