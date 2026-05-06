import { useState, useEffect } from 'react';
import { apiFetch } from '../utils/api.js';

// ── Generic slider ────────────────────────────────────────────────────────────
function Slider({ label, name, value, min, max, step = 0.01, color, onChange, hint }) {
  return (
    <div style={{ marginBottom: 20 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6, alignItems: 'baseline' }}>
        <div>
          <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-high)' }}>{label}</span>
          {hint && <span style={{ fontSize: 10.5, color: 'var(--text-low)', marginLeft: 8 }}>{hint}</span>}
        </div>
        <span style={{ fontSize: 14, fontWeight: 700, fontFamily: 'var(--mono)', color }}>{(value * 100).toFixed(0)}%</span>
      </div>
      <input
        type="range" min={min} max={max} step={step} value={value}
        onChange={e => onChange(name, parseFloat(e.target.value))}
        style={{ width: '100%', accentColor: color, cursor: 'pointer' }}
      />
      <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 2 }}>
        <span style={{ fontSize: 10, color: 'var(--text-low)' }}>{(min * 100).toFixed(0)}%</span>
        <span style={{ fontSize: 10, color: 'var(--text-low)' }}>{(max * 100).toFixed(0)}%</span>
      </div>
    </div>
  );
}

// ── Weight sum indicator ──────────────────────────────────────────────────────
function WeightSum({ values }) {
  const sum = values.reduce((a, b) => a + b, 0);
  const ok  = Math.abs(sum - 1) <= 0.01;
  return (
    <div style={{
      display: 'flex', alignItems: 'center', justifyContent: 'space-between',
      padding: '8px 12px', borderRadius: 'var(--r-sm)', marginBottom: 20,
      background: ok ? 'var(--green-soft)' : 'var(--amber-soft)',
      border: `1px solid ${ok ? 'rgba(52,211,153,.25)' : 'rgba(251,191,36,.3)'}`,
    }}>
      <span style={{ fontSize: 12, fontWeight: 600, color: ok ? 'var(--green)' : 'var(--amber)' }}>
        Weights sum: {(sum * 100).toFixed(1)}%
      </span>
      <span style={{ fontSize: 11.5, color: ok ? 'var(--green)' : 'var(--amber)' }}>
        {ok ? '✓ Valid' : '⚠ Should total 100%'}
      </span>
    </div>
  );
}

// ── Tier bar preview ──────────────────────────────────────────────────────────
function TierBar({ cfg }) {
  const tiers = [
    { label: 'NORMAL',   flex: cfg.normal_max,                  color: 'var(--green)',  bg: 'var(--green-soft)'  },
    { label: 'YELLOW',   flex: cfg.yellow_max - cfg.normal_max, color: 'var(--amber)',  bg: 'var(--amber-soft)'  },
    { label: 'RED',      flex: cfg.red_max    - cfg.yellow_max, color: 'var(--orange)', bg: 'var(--orange-soft)' },
    { label: 'CRITICAL', flex: 1              - cfg.red_max,    color: 'var(--red)',    bg: 'var(--red-soft)'    },
  ];
  return (
    <div style={{ display: 'flex', marginBottom: 28, borderRadius: 'var(--r-sm)', overflow: 'hidden', height: 30 }}>
      {tiers.map(({ label, flex, color, bg }) => (
        <div key={label} style={{
          flex, background: bg, display: 'flex', alignItems: 'center',
          justifyContent: 'center', fontSize: 10, fontWeight: 700, color,
          minWidth: 0, overflow: 'hidden', transition: 'flex 0.3s',
        }}>
          {flex > 0.08 ? label : ''}
        </div>
      ))}
    </div>
  );
}

const DEFAULTS = {
  normal_max: 0.25, yellow_max: 0.50, red_max: 0.75,
  min_risk_score: 0, max_recent_alerts: 12,
  ml_weight: 0.50, temporal_weight: 0.30, location_weight: 0.20,
  if_weight: 0.334, ae_weight: 0.333, rf_weight: 0.333,
};

export default function ConfigThresholds() {
  const [cfg, setCfg]       = useState(null);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved]   = useState(false);
  const [error, setError]   = useState('');
  const [apply, setApply]   = useState(true);

  useEffect(() => {
    apiFetch('/api/config/thresholds')
      .then(r => r.json())
      .then(d => setCfg({ ...DEFAULTS, ...d }))
      .catch(() => setCfg({ ...DEFAULTS }));
  }, []);

  function change(key, val) {
    setCfg(prev => ({ ...prev, [key]: val }));
    setSaved(false);
    setError('');
  }

  function validateTiers(c) {
    if (!c) return 'No config loaded';
    if (!(c.normal_max > 0))            return 'Normal max must be > 0';
    if (!(c.normal_max < c.yellow_max)) return 'Normal max must be < Yellow max';
    if (!(c.yellow_max < c.red_max))    return 'Yellow max must be < Red max';
    if (!(c.red_max < 1))               return 'Red max must be < 1';
    return '';
  }

  const topSum = cfg ? cfg.ml_weight + cfg.temporal_weight + cfg.location_weight : 1;
  const mlSum  = cfg ? cfg.if_weight + cfg.ae_weight + cfg.rf_weight : 1;
  const tierErr = cfg ? validateTiers(cfg) : '';
  const weightWarn = Math.abs(topSum - 1) > 0.01 || Math.abs(mlSum - 1) > 0.01;

  async function save() {
    if (tierErr) { setError(tierErr); return; }
    setSaving(true);
    try {
      const res = await apiFetch('/api/config/thresholds', {
        method: 'PUT',
        body: JSON.stringify({ ...cfg, apply }),
      });
      const data = await res.json();
      if (!res.ok) { setError(data.error || 'Save failed'); return; }
      setSaved(true);
      setTimeout(() => setSaved(false), 3000);
    } catch { setError('Network error'); }
    setSaving(false);
  }

  function reset() { setCfg({ ...DEFAULTS }); setSaved(false); setError(''); }

  if (!cfg) return <div className="loading"><div className="spinner" />Loading…</div>;

  const tierSummary = [
    { label: 'NORMAL',   range: `0 – ${cfg.normal_max.toFixed(2)}`,                             color: 'var(--green)'  },
    { label: 'YELLOW',   range: `${cfg.normal_max.toFixed(2)} – ${cfg.yellow_max.toFixed(2)}`,  color: 'var(--amber)'  },
    { label: 'RED',      range: `${cfg.yellow_max.toFixed(2)} – ${cfg.red_max.toFixed(2)}`,     color: 'var(--orange)' },
    { label: 'CRITICAL', range: `${cfg.red_max.toFixed(2)} – 1.00`,                             color: 'var(--red)'    },
  ];

  return (
    <div className="inv-page">
      <div className="inv-header">
        <div>
          <h1 className="inv-title">Severity Thresholds &amp; Scoring Weights</h1>
          <p className="inv-sub">Configure risk score calculation and severity tier boundaries</p>
        </div>
      </div>

      {/* ── Row 1: tiers (left) + filters & apply (right) ── */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 18, marginBottom: 18 }}>

        {/* Severity tier boundaries */}
        <div className="card" style={{ padding: 24 }}>
          <div className="card-title" style={{ marginBottom: 20 }}>Severity Tier Boundaries</div>
          <TierBar cfg={cfg} />

          <Slider label="Normal → Yellow" name="normal_max"
            value={cfg.normal_max} min={0.01} max={parseFloat((cfg.yellow_max - 0.01).toFixed(2))}
            color="var(--amber)" onChange={change} hint="Normal max" />
          <Slider label="Yellow → Red" name="yellow_max"
            value={cfg.yellow_max} min={parseFloat((cfg.normal_max + 0.01).toFixed(2))} max={parseFloat((cfg.red_max - 0.01).toFixed(2))}
            color="var(--orange)" onChange={change} hint="Yellow max" />
          <Slider label="Red → Critical" name="red_max"
            value={cfg.red_max} min={parseFloat((cfg.yellow_max + 0.01).toFixed(2))} max={0.99}
            color="var(--red)" onChange={change} hint="Red max" />

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 6, marginTop: 4 }}>
            {tierSummary.map(({ label, range, color }) => (
              <div key={label} style={{
                background: `color-mix(in srgb, ${color} 10%, transparent)`,
                border: `1px solid color-mix(in srgb, ${color} 25%, transparent)`,
                borderRadius: 'var(--r-sm)', padding: '6px 8px', textAlign: 'center',
              }}>
                <div style={{ fontSize: 9, fontWeight: 800, color, textTransform: 'uppercase', letterSpacing: '0.06em' }}>{label}</div>
                <div style={{ fontSize: 10, fontFamily: 'var(--mono)', color: 'var(--text-mid)', marginTop: 2 }}>{range}</div>
              </div>
            ))}
          </div>
        </div>

        {/* Alert filters + apply */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
          <div className="card" style={{ padding: 24 }}>
            <div className="card-title" style={{ marginBottom: 20 }}>Alert Filters</div>
            <Slider label="Minimum risk score to generate an alert" name="min_risk_score"
              value={cfg.min_risk_score} min={0} max={0.5}
              color="var(--cyan)" onChange={change} />
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6 }}>
                <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-high)' }}>Max recent alerts shown</span>
                <span style={{ fontSize: 14, fontWeight: 700, fontFamily: 'var(--mono)', color: 'var(--cyan)' }}>{cfg.max_recent_alerts}</span>
              </div>
              <input type="range" min={5} max={50} step={1} value={cfg.max_recent_alerts}
                onChange={e => change('max_recent_alerts', parseInt(e.target.value))}
                style={{ width: '100%', accentColor: 'var(--cyan)', cursor: 'pointer' }}
              />
            </div>
          </div>

          <div className="card" style={{ padding: 24 }}>
            <div className="card-title" style={{ marginBottom: 14 }}>Apply Settings</div>
            <label style={{ display: 'flex', alignItems: 'flex-start', gap: 10, marginBottom: 12, cursor: 'pointer' }}>
              <input type="checkbox" checked={apply} onChange={e => setApply(e.target.checked)}
                style={{ accentColor: 'var(--cyan)', width: 16, height: 16, marginTop: 2, flexShrink: 0 }} />
              <span style={{ fontSize: 13, color: 'var(--text-high)', lineHeight: 1.5 }}>
                Re-classify all loaded data immediately
              </span>
            </label>
            <p style={{ fontSize: 12, color: 'var(--text-mid)', marginBottom: 18, lineHeight: 1.6 }}>
              When checked, risk scores are recalculated from the component scores using the new weights, then severity tiers are re-applied to all loaded records.
            </p>

            {error && <div className="login-error" style={{ marginBottom: 12 }}>{error}</div>}
            {!error && tierErr && <div style={{ fontSize: 12, color: 'var(--amber)', marginBottom: 12 }}>⚠ {tierErr}</div>}
            {!error && !tierErr && weightWarn && (
              <div style={{ fontSize: 12, color: 'var(--amber)', marginBottom: 12 }}>
                ⚠ Scoring weights don't sum to 100% — scores may be scaled unexpectedly
              </div>
            )}

            <div style={{ display: 'flex', gap: 10 }}>
              <button className="btn" onClick={reset} style={{ flex: 1 }}>Reset to Defaults</button>
              <button
                onClick={save} disabled={saving || !!tierErr}
                style={{
                  flex: 2, padding: '10px 20px', borderRadius: 'var(--r-sm)', border: 'none',
                  background: saved
                    ? 'var(--green)'
                    : (saving || tierErr ? 'var(--bg-elevated)' : 'linear-gradient(135deg, var(--cyan), var(--blue))'),
                  color: saved ? '#fff' : (saving || tierErr ? 'var(--text-low)' : '#040d1a'),
                  fontSize: 14, fontWeight: 700, fontFamily: 'var(--sans)',
                  cursor: saving || tierErr ? 'not-allowed' : 'pointer',
                  transition: 'all 0.2s', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8,
                }}
              >
                {saving
                  ? <><div className="spinner" style={{ width: 14, height: 14, borderTopColor: 'currentColor' }} />Saving…</>
                  : saved ? '✓ Saved' : 'Save & Apply'}
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* ── Row 2: Scoring Weights (full width) ── */}
      <div className="card" style={{ padding: 24 }}>
        <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', marginBottom: 20 }}>
          <div>
            <div className="card-title">Scoring Weights</div>
            <div style={{ fontSize: 12, color: 'var(--text-mid)', marginTop: 4 }}>
              Controls how the unified risk score is calculated from ML model outputs, temporal anomaly detection, and location analysis
            </div>
          </div>
          <div style={{
            padding: '5px 12px', borderRadius: 'var(--r-sm)', fontSize: 11.5,
            background: 'var(--cyan-soft)', color: 'var(--cyan)',
            border: '1px solid rgba(34,211,238,.2)', fontWeight: 600,
          }}>
            Formula: ML × (IF×score + AE×score + RF×score) + Temporal×score + Location×score
          </div>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0 48px' }}>

          {/* Top-level weights */}
          <div>
            <div style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--text-mid)', textTransform: 'uppercase', letterSpacing: '0.07em', marginBottom: 16 }}>
              Top-level Component Weights
            </div>
            <WeightSum values={[cfg.ml_weight, cfg.temporal_weight, cfg.location_weight]} />

            {/* ML weight bar */}
            <div style={{ display: 'flex', gap: 0, marginBottom: 20, borderRadius: 'var(--r-sm)', overflow: 'hidden', height: 22 }}>
              {[
                { label: 'ML', flex: cfg.ml_weight,        color: 'var(--blue)',  bg: 'var(--blue-soft)'   },
                { label: 'Temporal', flex: cfg.temporal_weight, color: 'var(--purple)', bg: 'var(--purple-soft)' },
                { label: 'Location', flex: cfg.location_weight, color: 'var(--cyan)',  bg: 'var(--cyan-soft)'   },
              ].map(({ label, flex, color, bg }) => (
                <div key={label} style={{
                  flex, background: bg, display: 'flex', alignItems: 'center',
                  justifyContent: 'center', fontSize: 9.5, fontWeight: 700, color,
                  minWidth: 0, overflow: 'hidden', transition: 'flex 0.25s',
                }}>
                  {flex > 0.08 ? label : ''}
                </div>
              ))}
            </div>

            <Slider label="ML Models" name="ml_weight"
              value={cfg.ml_weight} min={0.05} max={0.9} color="var(--blue)" onChange={change}
              hint="IF + AE + RF combined" />
            <Slider label="Temporal Anomaly" name="temporal_weight"
              value={cfg.temporal_weight} min={0.0} max={0.9} color="var(--purple)" onChange={change}
              hint="Unusual time/hour patterns" />
            <Slider label="Location Anomaly" name="location_weight"
              value={cfg.location_weight} min={0.0} max={0.9} color="var(--cyan)" onChange={change}
              hint="Unusual source country" />
          </div>

          {/* ML sub-weights */}
          <div>
            <div style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--text-mid)', textTransform: 'uppercase', letterSpacing: '0.07em', marginBottom: 16 }}>
              ML Sub-weights (within ML Component)
            </div>
            <WeightSum values={[cfg.if_weight, cfg.ae_weight, cfg.rf_weight]} />

            {/* ML sub-weight bar */}
            <div style={{ display: 'flex', gap: 0, marginBottom: 20, borderRadius: 'var(--r-sm)', overflow: 'hidden', height: 22 }}>
              {[
                { label: 'Isolation Forest', flex: cfg.if_weight, color: 'var(--orange)', bg: 'var(--orange-soft)' },
                { label: 'Autoencoder',      flex: cfg.ae_weight, color: 'var(--green)',  bg: 'var(--green-soft)'  },
                { label: 'Random Forest',    flex: cfg.rf_weight, color: 'var(--amber)',  bg: 'var(--amber-soft)'  },
              ].map(({ label, flex, color, bg }) => (
                <div key={label} style={{
                  flex, background: bg, display: 'flex', alignItems: 'center',
                  justifyContent: 'center', fontSize: 9.5, fontWeight: 700, color,
                  minWidth: 0, overflow: 'hidden', transition: 'flex 0.25s',
                }}>
                  {flex > 0.12 ? label.split(' ')[0] : ''}
                </div>
              ))}
            </div>

            <Slider label="Isolation Forest (IF)" name="if_weight"
              value={cfg.if_weight} min={0.0} max={0.9} color="var(--orange)" onChange={change}
              hint="Unsupervised anomaly detection" />
            <Slider label="Autoencoder (AE)" name="ae_weight"
              value={cfg.ae_weight} min={0.0} max={0.9} color="var(--green)" onChange={change}
              hint="Deep learning reconstruction error" />
            <Slider label="Random Forest (RF)" name="rf_weight"
              value={cfg.rf_weight} min={0.0} max={0.9} color="var(--amber)" onChange={change}
              hint="Supervised classification confidence" />
          </div>
        </div>
      </div>
    </div>
  );
}
