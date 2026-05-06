import { useState, useRef, useEffect } from 'react';
import { apiFetch } from '../utils/api.js';

// ── Tab button ────────────────────────────────────────────────────────────────
function Tab({ label, active, onClick }) {
  return (
    <button
      onClick={onClick}
      style={{
        padding: '8px 22px', borderRadius: 'var(--r-sm)',
        border: `1px solid ${active ? 'var(--cyan)' : 'var(--border-default)'}`,
        background: active ? 'color-mix(in srgb, var(--cyan) 12%, transparent)' : 'transparent',
        color: active ? 'var(--cyan)' : 'var(--text-mid)',
        fontWeight: 600, fontSize: 13, cursor: 'pointer',
        transition: 'all 0.15s ease',
      }}
    >
      {label}
    </button>
  );
}

// ── Upload zone ───────────────────────────────────────────────────────────────
function DropZone({ onFile, uploading }) {
  const [dragOver, setDragOver] = useState(false);
  const inputRef = useRef(null);

  return (
    <div
      onClick={() => !uploading && inputRef.current?.click()}
      onDragOver={e => { e.preventDefault(); setDragOver(true); }}
      onDragLeave={() => setDragOver(false)}
      onDrop={e => {
        e.preventDefault(); setDragOver(false);
        const f = e.dataTransfer.files[0];
        if (f) onFile(f);
      }}
      style={{
        border: `2px dashed ${dragOver ? 'var(--cyan)' : 'var(--border-default)'}`,
        borderRadius: 'var(--r-md)', padding: '32px 20px',
        textAlign: 'center', cursor: uploading ? 'default' : 'pointer',
        background: dragOver ? 'color-mix(in srgb, var(--cyan) 6%, transparent)' : 'var(--bg-surface)',
        transition: 'all 0.2s ease',
      }}
    >
      <input
        ref={inputRef} type="file" accept=".csv" style={{ display: 'none' }}
        onChange={e => { const f = e.target.files[0]; if (f) onFile(f); e.target.value = ''; }}
      />
      <div style={{ fontSize: 28, marginBottom: 8 }}>📤</div>
      <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-high)', marginBottom: 4 }}>
        Drop CSV here or click to browse
      </div>
      <div style={{ fontSize: 11, color: 'var(--text-low)' }}>CSV files only</div>
    </div>
  );
}

// ── File list ─────────────────────────────────────────────────────────────────
function UploadedFiles({ files, onDelete }) {
  if (!files.length) return (
    <div style={{ textAlign: 'center', padding: '20px 0', color: 'var(--text-low)', fontSize: 12 }}>
      No profile files uploaded yet
    </div>
  );
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      {files.map(f => (
        <div key={f.name} style={{
          display: 'flex', alignItems: 'center', gap: 10,
          padding: '8px 12px', background: 'var(--bg-surface)',
          borderRadius: 'var(--r-sm)', border: '1px solid var(--border-subtle)',
        }}>
          <span style={{ fontSize: 16 }}>📄</span>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--text-high)',
              overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {f.name}
            </div>
            <div style={{ fontSize: 10.5, color: 'var(--text-low)', marginTop: 1 }}>
              {(f.size / 1024 / 1024).toFixed(2)} MB · {new Date(f.uploadedAt).toLocaleString()}
            </div>
          </div>
          <button
            onClick={() => onDelete(f.name)}
            style={{ background: 'none', border: 'none', cursor: 'pointer',
              color: 'var(--red)', fontSize: 15, opacity: 0.7, flexShrink: 0 }}
          >
            🗑
          </button>
        </div>
      ))}
    </div>
  );
}

// ── Profile upload panel ──────────────────────────────────────────────────────
function ProfileUploadPanel({ type, title, description, columns, example }) {
  const [files, setFiles]       = useState([]);
  const [uploading, setUploading] = useState(false);
  const [feedback, setFeedback] = useState(null);

  function loadFiles() {
    apiFetch(`/api/profiles/uploads?type=${type}`)
      .then(r => r.json())
      .then(setFiles)
      .catch(() => {});
  }

  useEffect(() => { loadFiles(); }, [type]);

  async function handleFile(file) {
    setUploading(true);
    setFeedback(null);
    try {
      const token = localStorage.getItem('soc-auth-token');
      const form = new FormData();
      form.append('file', file);
      const res = await fetch(`/api/profiles/upload/${type}`, {
        method: 'POST',
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        body: form,
      });
      const data = await res.json();
      if (!res.ok) setFeedback({ ok: false, msg: data.error });
      else { setFeedback({ ok: true, msg: `"${file.name}" uploaded.` }); loadFiles(); }
    } catch (err) {
      setFeedback({ ok: false, msg: err.message });
    }
    setUploading(false);
  }

  async function handleDelete(name) {
    if (!window.confirm(`Delete "${name}"?`)) return;
    await apiFetch(`/api/profiles/uploads/${type}/${encodeURIComponent(name)}`, { method: 'DELETE' });
    loadFiles();
  }

  return (
    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 20, alignItems: 'start' }}>

      {/* Left: upload + format */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        <div className="card" style={{ padding: '18px' }}>
          <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-high)', marginBottom: 12 }}>
            {title}
          </div>
          <div style={{ fontSize: 12, color: 'var(--text-mid)', marginBottom: 14, lineHeight: 1.6 }}>
            {description}
          </div>
          <DropZone onFile={handleFile} uploading={uploading} />
          {uploading && (
            <div style={{ marginTop: 10, textAlign: 'center', color: 'var(--cyan)', fontSize: 13 }}>
              <div className="spinner" style={{ display: 'inline-block', marginRight: 8 }} />
              Uploading…
            </div>
          )}
          {feedback && (
            <div style={{
              marginTop: 10, padding: '8px 12px', borderRadius: 'var(--r-sm)', fontSize: 12,
              background: feedback.ok
                ? 'color-mix(in srgb, var(--green) 10%, transparent)'
                : 'color-mix(in srgb, var(--red) 10%, transparent)',
              border: `1px solid ${feedback.ok
                ? 'color-mix(in srgb, var(--green) 30%, transparent)'
                : 'color-mix(in srgb, var(--red) 30%, transparent)'}`,
              color: feedback.ok ? 'var(--green)' : 'var(--red)',
            }}>
              {feedback.msg}
            </div>
          )}
        </div>

        {/* Format guide */}
        <div className="card" style={{ padding: '14px 18px' }}>
          <div style={{ fontSize: 11, fontWeight: 700, textTransform: 'uppercase',
            letterSpacing: '0.1em', color: 'var(--text-low)', marginBottom: 10 }}>
            Expected Columns
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginBottom: 12 }}>
            {columns.map(([col, req, desc]) => (
              <div key={col} style={{ display: 'flex', alignItems: 'flex-start', gap: 8 }}>
                <code style={{
                  fontSize: 10.5, fontFamily: 'var(--mono)', color: 'var(--cyan)',
                  background: 'var(--bg-surface)', padding: '1px 6px',
                  borderRadius: 4, flexShrink: 0, whiteSpace: 'nowrap',
                }}>
                  {col}
                </code>
                <span style={{
                  fontSize: 10, fontWeight: 700, padding: '1px 6px', borderRadius: 99,
                  flexShrink: 0,
                  background: req === 'Required'
                    ? 'color-mix(in srgb, var(--red) 12%, transparent)'
                    : 'color-mix(in srgb, var(--cyan) 8%, transparent)',
                  color: req === 'Required' ? 'var(--red)' : 'var(--text-low)',
                }}>
                  {req}
                </span>
                <span style={{ fontSize: 11, color: 'var(--text-low)', paddingTop: 1 }}>{desc}</span>
              </div>
            ))}
          </div>

          <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-low)',
            textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: 6 }}>
            Example Row
          </div>
          <pre style={{
            fontSize: 10.5, fontFamily: 'var(--mono)', color: 'var(--text-mid)',
            background: 'var(--bg-surface)', padding: '8px 10px',
            borderRadius: 'var(--r-sm)', margin: 0, whiteSpace: 'pre-wrap', wordBreak: 'break-all',
          }}>
            {example}
          </pre>
        </div>
      </div>

      {/* Right: uploaded files */}
      <div className="card" style={{ padding: '18px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
          <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-high)' }}>
            Uploaded Files
          </div>
          <span style={{
            fontSize: 10, padding: '2px 8px', borderRadius: 99,
            background: 'var(--bg-surface)', color: 'var(--text-low)',
            border: '1px solid var(--border-subtle)',
          }}>
            {files.length} file{files.length !== 1 ? 's' : ''}
          </span>
        </div>
        <UploadedFiles files={files} onDelete={handleDelete} />
      </div>
    </div>
  );
}

// ── Main page ─────────────────────────────────────────────────────────────────
export default function ConfigProfiles() {
  const [tab, setTab] = useState('temporal');

  return (
    <div className="inv-page">
      <div className="inv-header">
        <div>
          <h1 className="inv-title">Profile Refinement</h1>
          <p className="inv-sub">Upload user behaviour profiles to enhance anomaly detection</p>
        </div>
      </div>

      <div style={{
        padding: '12px 16px', marginBottom: 24, borderRadius: 'var(--r-md)',
        background: 'color-mix(in srgb, var(--cyan) 6%, transparent)',
        border: '1px solid color-mix(in srgb, var(--cyan) 20%, transparent)',
        fontSize: 12.5, color: 'var(--text-mid)', lineHeight: 1.7,
      }}>
        <strong style={{ color: 'var(--cyan)' }}>How this works:</strong> Upload CSV files
        containing your organisation's normal user behaviour — typical working hours (temporal)
        and expected source countries (location). These profiles are stored and used by the
        data science team to retrain the anomaly detection model to reduce false positives
        specific to your environment.
      </div>

      <div style={{ display: 'flex', gap: 8, marginBottom: 24 }}>
        <Tab label="Temporal Profiles" active={tab === 'temporal'} onClick={() => setTab('temporal')} />
        <Tab label="Location Profiles" active={tab === 'location'} onClick={() => setTab('location')} />
      </div>

      {tab === 'temporal' && (
        <ProfileUploadPanel
          type="temporal"
          title="Upload Temporal Profiles"
          description={
            'Each row represents one user\'s normal activity window — days of the week ' +
            'and hours they typically work. The model uses this to distinguish between ' +
            'normal after-hours access and genuine anomalies.'
          }
          columns={[
            ['user_id / username', 'Required', 'User identifier (IP, username, or employee ID)'],
            ['day_of_week',        'Required', '0=Sun … 6=Sat, comma-separated or one per row'],
            ['hour_start',         'Required', 'Typical start hour (0–23)'],
            ['hour_end',           'Required', 'Typical end hour (0–23)'],
            ['timezone',           'Optional', 'User\'s timezone (e.g. Asia/Riyadh)'],
            ['department',         'Optional', 'Team or department label'],
          ]}
          example={'user_id,day_of_week,hour_start,hour_end,timezone\n192.168.1.10,1,8,17,Asia/Riyadh\n192.168.1.10,2,8,17,Asia/Riyadh'}
        />
      )}

      {tab === 'location' && (
        <ProfileUploadPanel
          type="location"
          title="Upload Location Profiles"
          description={
            'Each row defines which countries a user is expected to connect from. ' +
            'Traffic from unlisted countries will receive a higher location anomaly score.'
          }
          columns={[
            ['user_id / username', 'Required', 'User identifier (IP, username, or employee ID)'],
            ['country',            'Required', 'ISO 3166-1 alpha-2 country code (e.g. SA, US)'],
            ['is_primary',         'Optional', 'TRUE if this is the user\'s home country'],
            ['vpn_allowed',        'Optional', 'TRUE if VPN access from this country is permitted'],
            ['department',         'Optional', 'Team or department label'],
          ]}
          example={'user_id,country,is_primary,vpn_allowed\n192.168.1.10,SA,TRUE,FALSE\n192.168.1.10,US,FALSE,TRUE'}
        />
      )}
    </div>
  );
}
