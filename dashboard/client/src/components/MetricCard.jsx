const PALETTES = {
  green:  { accent: 'var(--green)',  dim: 'var(--green-soft)'  },
  cyan:   { accent: 'var(--cyan)',   dim: 'var(--cyan-soft)'   },
  red:    { accent: 'var(--red)',    dim: 'var(--red-soft)'    },
  amber:  { accent: 'var(--amber)',  dim: 'var(--amber-soft)'  },
  orange: { accent: 'var(--orange)', dim: 'var(--orange-soft)' },
  blue:   { accent: 'var(--blue)',   dim: 'var(--blue-soft)'   },
  purple: { accent: 'var(--purple)', dim: 'var(--purple-soft)' },
};

const TAGS = {
  'Packets / sec':   'PKT/S',
  'Detected Attacks':'ATCK',
  'CPU Usage':       'CPU',
  'Critical Alerts': 'CRIT',
};

export default function MetricCard({ label, value, unit = '', color = 'green', icon }) {
  const p = PALETTES[color] || PALETTES.green;
  const tag = TAGS[label] || label.split(/[\s/]+/).slice(0, 2).map(w => w.slice(0, 4).toUpperCase()).join('-');

  return (
    <div
      className="card metric-card"
      style={{ '--mc-accent': p.accent, '--mc-dim': p.dim }}
    >
      <div className="mc-icon">{tag}</div>
      <div>
        <div className="mc-value">
          {typeof value === 'number' ? value.toLocaleString() : (value ?? '—')}
          {unit && <span className="mc-unit">{unit}</span>}
        </div>
        <div className="mc-label">{label}</div>
      </div>
    </div>
  );
}
