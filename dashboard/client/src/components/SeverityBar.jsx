import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid,
  Tooltip, Cell, ResponsiveContainer, LabelList,
} from 'recharts';

const SEV_COLOR = {
  NORMAL:   '#00e676',
  YELLOW:   '#ffb300',
  RED:      '#ff6d00',
  CRITICAL: '#ff1744',
};

function CustomTooltip({ active, payload }) {
  if (!active || !payload?.length) return null;
  const d = payload[0];
  return (
    <div style={{
      background: 'var(--bg-elevated)',
      border: '1px solid var(--border-default)',
      borderRadius: '2px', padding: '9px 13px',
      boxShadow: 'var(--shadow-md)',
    }}>
      <p style={{ fontFamily: 'var(--condensed)', fontSize: 10.5, fontWeight: 800, color: SEV_COLOR[d.payload.name] || 'var(--text-high)', marginBottom: 2, textTransform: 'uppercase', letterSpacing: '0.10em' }}>
        {d.payload.name}
      </p>
      <p style={{ fontSize: 16, fontWeight: 700, fontFamily: 'var(--mono)', color: 'var(--text-high)' }}>
        {d.value}
      </p>
    </div>
  );
}

const tickStyle = {
  fill: 'var(--text-mid)',
  fontSize: 11, fontFamily: 'var(--condensed)',
  fontWeight: 700, letterSpacing: '0.08em',
  textTransform: 'uppercase',
};

export default function SeverityBar({ data }) {
  return (
    <div className="card">
      <div className="card-head">
        <span className="card-title">Severity Overview</span>
      </div>
      <div className="card-body" style={{ height: 290, padding: '14px 10px 10px 0' }}>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart
            data={data}
            layout="vertical"
            margin={{ top: 0, right: 42, left: 14, bottom: 0 }}
            barCategoryGap="30%"
          >
            <CartesianGrid strokeDasharray="3 4" stroke="var(--border-faint)" horizontal={false} />
            <XAxis
              type="number"
              tick={{ fill: 'var(--text-low)', fontSize: 10, fontFamily: 'var(--mono)' }}
              axisLine={false} tickLine={false}
            />
            <YAxis
              type="category" dataKey="name"
              tick={tickStyle}
              axisLine={false} tickLine={false}
              width={72}
            />
            <Tooltip content={<CustomTooltip />} cursor={{ fill: 'var(--border-faint)' }} />
            <Bar dataKey="value" radius={0}>
              {data.map((entry, i) => (
                <Cell key={i} fill={SEV_COLOR[entry.name] || '#2979ff'} fillOpacity={0.85} />
              ))}
              <LabelList
                dataKey="value"
                position="right"
                style={{ fill: 'var(--text-mid)', fontSize: 11, fontFamily: 'var(--mono)', fontWeight: 600 }}
              />
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
