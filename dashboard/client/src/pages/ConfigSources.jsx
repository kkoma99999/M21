import { useState, useEffect } from 'react';
import { Building2, Shield, Flame, Globe } from 'lucide-react';
import { apiFetch } from '../utils/api.js';

function Toggle({ enabled, onToggle }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
      <span style={{ fontSize: 11.5, fontWeight: 600, color: enabled ? 'var(--green)' : 'var(--text-low)' }}>
        {enabled ? 'Enabled' : 'Disabled'}
      </span>
      <div
        onClick={() => onToggle(!enabled)}
        style={{
          width: 38, height: 22, borderRadius: 99, cursor: 'pointer',
          background: enabled ? 'var(--green)' : 'var(--bg-surface)',
          border: `1px solid ${enabled ? 'var(--green)' : 'var(--border-default)'}`,
          position: 'relative', transition: 'all 0.2s',
        }}
      >
        <div style={{
          width: 16, height: 16, borderRadius: '50%', background: '#fff',
          position: 'absolute', top: 2, left: enabled ? 18 : 2,
          transition: 'left 0.2s', boxShadow: '0 1px 3px rgba(0,0,0,0.3)',
        }} />
      </div>
    </div>
  );
}

function Field({ label, name, value, onChange, type = 'text', placeholder = '', half = false }) {
  return (
    <div style={{ marginBottom: 14, gridColumn: half ? 'span 1' : undefined }}>
      <label style={{
        display: 'block', fontSize: 11, fontWeight: 700, color: 'var(--text-label)',
        textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 5,
      }}>
        {label}
      </label>
      <input
        type={type} value={value ?? ''} placeholder={placeholder}
        onChange={e => onChange(name, type === 'number' ? (parseInt(e.target.value) || 0) : e.target.value)}
        style={{
          width: '100%', padding: '8px 12px',
          borderRadius: 'var(--r-sm)', border: '1px solid var(--border-default)',
          background: 'var(--bg-elevated)', color: 'var(--text-high)',
          fontSize: 13, fontFamily: 'var(--mono)', outline: 'none',
          transition: 'border-color 0.18s',
        }}
        onFocus={e => e.target.style.borderColor = 'var(--cyan)'}
        onBlur={e => e.target.style.borderColor  = 'var(--border-default)'}
      />
    </div>
  );
}

function Section({ title, icon: Icon, description, enabled, onToggle, children }) {
  return (
    <div className="card" style={{ marginBottom: 14 }}>
      <div className="card-head">
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <Icon size={18} strokeWidth={1.75} style={{ color: 'var(--text-mid)', flexShrink: 0 }} />
          <div>
            <div className="card-title">{title}</div>
            <div style={{ fontSize: 11.5, color: 'var(--text-mid)', marginTop: 2, fontWeight: 400, textTransform: 'none', letterSpacing: 0 }}>{description}</div>
          </div>
        </div>
        <Toggle enabled={enabled} onToggle={onToggle} />
      </div>
      {enabled && (
        <div style={{ padding: '20px 24px' }}>
          {children}
        </div>
      )}
    </div>
  );
}

const DEFAULT_CFG = {
  ldap:     { enabled: false, host: '', port: 389,  baseDN: '', username: '' },
  vpn:      { enabled: false, logPath: '' },
  firewall: { enabled: false, host: '', port: 514,  protocol: 'UDP' },
  geoip:    { enabled: false, dbPath: '' },
};

export default function ConfigSources() {
  const [cfg, setCfg]       = useState(null);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved]   = useState(false);
  const [error, setError]   = useState('');

  useEffect(() => {
    apiFetch('/api/config/sources').then(r => r.json()).then(setCfg).catch(() => setCfg({ ...DEFAULT_CFG }));
  }, []);

  function updateSection(section, key, value) {
    setCfg(prev => ({ ...prev, [section]: { ...prev[section], [key]: value } }));
    setSaved(false);
  }

  async function save() {
    setSaving(true);
    setError('');
    try {
      const res = await apiFetch('/api/config/sources', {
        method: 'PUT', body: JSON.stringify(cfg),
      });
      if (!res.ok) { setError('Save failed'); return; }
      setSaved(true);
      setTimeout(() => setSaved(false), 3000);
    } catch { setError('Network error'); }
    setSaving(false);
  }

  if (!cfg) return <div className="loading"><div className="spinner" />Loading…</div>;

  return (
    <div className="inv-page">
      <div className="inv-header">
        <div>
          <h1 className="inv-title">Log Sources</h1>
          <p className="inv-sub">Configure external log integrations and data sources</p>
        </div>
        <button
          onClick={save} disabled={saving}
          style={{
            padding: '10px 24px', borderRadius: 'var(--r-sm)', border: 'none',
            background: saved ? 'var(--green)' : 'linear-gradient(135deg, var(--cyan), var(--blue))',
            color: saved ? '#fff' : '#040d1a',
            fontSize: 14, fontWeight: 700, fontFamily: 'var(--sans)',
            cursor: saving ? 'not-allowed' : 'pointer', transition: 'all 0.2s',
            display: 'flex', alignItems: 'center', gap: 8,
          }}
        >
          {saving
            ? <><div className="spinner" style={{ width: 14, height: 14, borderTopColor: 'currentColor' }} />Saving…</>
            : saved ? '✓ Saved' : 'Save All'}
        </button>
      </div>

      {error && <div className="login-error" style={{ marginBottom: 14 }}>{error}</div>}

      {/* AD / LDAP */}
      <Section
        title="Active Directory / LDAP"
        icon={Building2}
        description="Pull authentication events and user context from an AD/LDAP directory"
        enabled={cfg.ldap.enabled}
        onToggle={v => updateSection('ldap', 'enabled', v)}
      >
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0 20px' }}>
          <Field label="Host / IP Address" name="host" value={cfg.ldap.host}
            onChange={(k, v) => updateSection('ldap', k, v)} placeholder="192.168.1.10" />
          <Field label="Port" name="port" type="number" value={cfg.ldap.port}
            onChange={(k, v) => updateSection('ldap', k, v)} placeholder="389" />
          <Field label="Base DN" name="baseDN" value={cfg.ldap.baseDN}
            onChange={(k, v) => updateSection('ldap', k, v)} placeholder="DC=company,DC=local" />
          <Field label="Bind Username" name="username" value={cfg.ldap.username}
            onChange={(k, v) => updateSection('ldap', k, v)} placeholder="ldap-reader@company.local" />
        </div>
        <div style={{ fontSize: 11.5, color: 'var(--text-mid)', marginTop: 4 }}>
          Bind password is managed via environment variable <code style={{ color: 'var(--cyan)', fontFamily: 'var(--mono)' }}>LDAP_BIND_PASSWORD</code>.
        </div>
      </Section>

      {/* VPN */}
      <Section
        title="VPN Access Logs"
        icon={Shield}
        description="Ingest authentication and session events from your VPN gateway"
        enabled={cfg.vpn.enabled}
        onToggle={v => updateSection('vpn', 'enabled', v)}
      >
        <Field label="Log File Path" name="logPath" value={cfg.vpn.logPath}
          onChange={(k, v) => updateSection('vpn', k, v)} placeholder="/var/log/vpn/access.log" />
      </Section>

      {/* Firewall / Syslog */}
      <Section
        title="Firewall / Syslog"
        icon={Flame}
        description="Receive syslog streams from firewalls, routers, or IDS/IPS appliances"
        enabled={cfg.firewall.enabled}
        onToggle={v => updateSection('firewall', 'enabled', v)}
      >
        <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr 1fr', gap: '0 20px' }}>
          <Field label="Syslog Host / IP" name="host" value={cfg.firewall.host}
            onChange={(k, v) => updateSection('firewall', k, v)} placeholder="192.168.1.1" />
          <Field label="Port" name="port" type="number" value={cfg.firewall.port}
            onChange={(k, v) => updateSection('firewall', k, v)} placeholder="514" />
          <div style={{ marginBottom: 14 }}>
            <label style={{
              display: 'block', fontSize: 11, fontWeight: 700, color: 'var(--text-label)',
              textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 5,
            }}>Protocol</label>
            <select
              value={cfg.firewall.protocol}
              onChange={e => updateSection('firewall', 'protocol', e.target.value)}
              className="sel" style={{ width: '100%', padding: '8px 12px' }}
            >
              <option value="UDP">UDP</option>
              <option value="TCP">TCP</option>
            </select>
          </div>
        </div>
      </Section>

      {/* GeoIP */}
      <Section
        title="GeoIP Enrichment"
        icon={Globe}
        description="Enrich alerts with geographic origin data using a MaxMind GeoIP2 database"
        enabled={cfg.geoip.enabled}
        onToggle={v => updateSection('geoip', 'enabled', v)}
      >
        <Field label="MaxMind DB Path (.mmdb)" name="dbPath" value={cfg.geoip.dbPath}
          onChange={(k, v) => updateSection('geoip', k, v)} placeholder="/etc/geoip/GeoLite2-City.mmdb" />
      </Section>
    </div>
  );
}
