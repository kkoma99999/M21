const PALETTES = {
  green:  { accent: 'var(--green)'  },
  cyan:   { accent: 'var(--cyan)'   },
  red:    { accent: 'var(--red)'    },
  amber:  { accent: 'var(--amber)'  },
  orange: { accent: 'var(--orange)' },
  blue:   { accent: 'var(--blue)'   },
  purple: { accent: 'var(--purple)' },
};

const TAGS = {
  'Packets / sec':    'PKT/S',
  'Detected Attacks': 'ATCK',
  'CPU Usage':        'CPU',
  'Critical Alerts':  'CRIT',
};

export default function MetricCard({ label, value, unit = '', color = 'green', icon: Icon }) {
  const p = PALETTES[color] || PALETTES.green;
  const tag = TAGS[label] || label.split(/[\s/]+/).slice(0, 2).map(w => w.slice(0, 4).toUpperCase()).join('-');

  return (
    <div className="card metric-card" style={{ '--mc-accent': p.accent }}>
      <div className="mc-icon">
        {Icon ? <Icon size={18} strokeWidth={2} /> : tag}
      </div>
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
