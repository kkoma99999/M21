import { useMemo } from 'react';
import {
  PieChart, Pie, Cell, Legend, Tooltip, ResponsiveContainer,
} from 'recharts';

const COLORS = [
  '#00e676', '#ff1744', '#ffb300', '#00e5ff',
  '#2979ff', '#ff6d00', '#d500f9', '#76ff03',
];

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
      <p style={{ fontFamily: 'var(--condensed)', fontSize: 11, fontWeight: 800, color: d.payload.fill, marginBottom: 2, letterSpacing: '0.08em', textTransform: 'uppercase' }}>
        {d.name}
      </p>
      <p style={{ fontSize: 15, fontWeight: 700, color: 'var(--text-high)', fontFamily: 'var(--mono)' }}>
        {d.value}
      </p>
    </div>
  );
}

function renderLegend({ payload }) {
  return (
    <ul style={{
      display: 'flex', flexWrap: 'wrap', gap: '5px 12px',
      justifyContent: 'center', listStyle: 'none',
      padding: '4px 8px 0',
    }}>
      {payload.map((entry, i) => (
        <li key={i} style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
          <span style={{
            width: 6, height: 6, borderRadius: '1px',
            background: entry.color, flexShrink: 0,
          }} />
          <span style={{ fontFamily: 'var(--condensed)', fontSize: 11, fontWeight: 700, color: 'var(--text-mid)', letterSpacing: '0.06em', textTransform: 'uppercase' }}>
            {entry.value}
          </span>
        </li>
      ))}
    </ul>
  );
}

export default function ThreatDonut({ data }) {
  const total = useMemo(() => data.reduce((s, d) => s + d.value, 0), [data]);

  return (
    <div className="card">
      <div className="card-head">
        <span className="card-title">Threat Distribution</span>
        <span style={{ fontFamily: 'var(--mono)', fontSize: 10, color: 'var(--text-mid)', letterSpacing: '0.08em' }}>
          {total} events
        </span>
      </div>
      <div className="card-body" style={{ height: 290, position: 'relative', padding: '10px 6px 6px' }}>
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie
              data={data}
              cx="50%"
              cy="44%"
              innerRadius="50%"
              outerRadius="70%"
              paddingAngle={1}
              dataKey="value"
              strokeWidth={0}
            >
              {data.map((_, i) => (
                <Cell
                  key={i}
                  fill={COLORS[i % COLORS.length]}
                  opacity={0.88}
                />
              ))}
            </Pie>
            <Tooltip content={<CustomTooltip />} />
            <Legend content={renderLegend} />
          </PieChart>
        </ResponsiveContainer>

        {/* Center label */}
        <div style={{
          position: 'absolute',
          top: 'calc(44% - 4px)',
          left: '50%',
          transform: 'translate(-50%, -50%)',
          textAlign: 'center', pointerEvents: 'none',
        }}>
          <div style={{
            fontSize: 24, fontWeight: 700,
            fontFamily: 'var(--mono)', color: 'var(--text-high)',
            lineHeight: 1,
          }}>
            {total}
          </div>
          <div style={{
            fontFamily: 'var(--condensed)',
            fontSize: 9, fontWeight: 800,
            textTransform: 'uppercase', letterSpacing: '0.14em',
            color: 'var(--text-low)', marginTop: 4,
          }}>
            Threats
          </div>
        </div>
      </div>
    </div>
  );
}
