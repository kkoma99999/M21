import {
  AreaChart, Area, XAxis, YAxis, CartesianGrid,
  Tooltip, ResponsiveContainer,
} from 'recharts';

function CustomTooltip({ active, payload }) {
  if (!active || !payload?.length) return null;
  const d = payload[0];
  return (
    <div style={{
      background: 'var(--bg-elevated)',
      border: '1px solid var(--border-default)',
      borderRadius: '2px',
      padding: '9px 14px',
      boxShadow: 'var(--shadow-md)',
    }}>
      <p style={{ fontSize: 10, color: 'var(--text-mid)', marginBottom: 4, fontFamily: 'var(--mono)', letterSpacing: '0.06em' }}>
        {d.payload.timestamp}
      </p>
      <p style={{ fontSize: 16, fontWeight: 600, color: 'var(--green)', fontFamily: 'var(--mono)' }}>
        {Number(d.value).toFixed(2)}
        <span style={{ fontSize: 10, fontWeight: 500, marginLeft: 5, color: 'var(--text-mid)' }}>pkt/s</span>
      </p>
    </div>
  );
}

const tickStyle = { fill: 'var(--text-low)', fontSize: 10, fontFamily: 'var(--mono)' };

export default function TrafficChart({ data }) {
  const sliced = data.slice(-120);

  return (
    <div className="card">
      <div className="card-head">
        <span className="card-title">Traffic Monitor</span>
        <span style={{ fontSize: 10, color: 'var(--green)', fontFamily: 'var(--mono)', letterSpacing: '0.12em' }}>
          ● LIVE FEED
        </span>
      </div>
      <div className="card-body" style={{ height: 270, padding: '16px 6px 6px 0' }}>
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={sliced} margin={{ top: 6, right: 16, left: -14, bottom: 0 }}>
            <defs>
              <linearGradient id="trafficFill" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%"   stopColor="#00e676" stopOpacity={0.22} />
                <stop offset="100%" stopColor="#00e676" stopOpacity={0.01} />
              </linearGradient>
              <linearGradient id="trafficStroke" x1="0" y1="0" x2="1" y2="0">
                <stop offset="0%"   stopColor="#00e5ff" />
                <stop offset="100%" stopColor="#00e676" />
              </linearGradient>
            </defs>
            <CartesianGrid strokeDasharray="3 4" stroke="var(--border-faint)" vertical={false} />
            <XAxis
              dataKey="timestamp"
              tick={tickStyle}
              axisLine={false} tickLine={false}
              interval="preserveStartEnd"
              tickFormatter={v => v ? String(v).slice(-8) : ''}
            />
            <YAxis tick={tickStyle} axisLine={false} tickLine={false} width={46} />
            <Tooltip content={<CustomTooltip />} cursor={{ stroke: 'var(--border-strong)', strokeWidth: 1 }} />
            <Area
              type="monotone"
              dataKey="packets"
              stroke="url(#trafficStroke)"
              strokeWidth={1.5}
              fill="url(#trafficFill)"
              dot={false}
              activeDot={{ r: 3, fill: 'var(--green)', stroke: 'var(--bg-elevated)', strokeWidth: 2 }}
            />
          </AreaChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
