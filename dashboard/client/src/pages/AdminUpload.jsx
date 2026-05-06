import { useState, useRef, useEffect } from 'react';
import { apiFetch } from '../utils/api.js';

function FileDropZone({ onFile, uploading, accept = '.csv' }) {
  const [dragOver, setDragOver] = useState(false);
  const inputRef = useRef(null);

  function handleDrop(e) {
    e.preventDefault();
    setDragOver(false);
    const f = e.dataTransfer.files[0];
    if (f) onFile(f);
  }

  return (
    <div
      onClick={() => !uploading && inputRef.current?.click()}
      onDragOver={e => { e.preventDefault(); setDragOver(true); }}
      onDragLeave={() => setDragOver(false)}
      onDrop={handleDrop}
      style={{
        border: `2px dashed ${dragOver ? 'var(--cyan)' : 'var(--border-default)'}`,
        borderRadius: 'var(--r-md)', padding: '36px 24px',
        textAlign: 'center', cursor: uploading ? 'default' : 'pointer',
        background: dragOver ? 'color-mix(in srgb, var(--cyan) 6%, transparent)' : 'var(--bg-surface)',
        transition: 'all 0.2s ease',
      }}
    >
      <input
        ref={inputRef} type="file" accept={accept} style={{ display: 'none' }}
        onChange={e => { const f = e.target.files[0]; if (f) onFile(f); e.target.value = ''; }}
      />
      <div style={{ fontSize: 32, marginBottom: 10 }}>📂</div>
      <div style={{ fontSize: 14, fontWeight: 600, color: 'var(--text-high)', marginBottom: 4 }}>
        Drop a CSV file here, or click to browse
      </div>
      <div style={{ fontSize: 11.5, color: 'var(--text-low)' }}>
        CSV files only · max 300 MB
      </div>
    </div>
  );
}

function FileList({ files, onDelete }) {
  if (!files.length) return (
    <div style={{ textAlign: 'center', padding: '28px 0', color: 'var(--text-low)', fontSize: 12.5 }}>
      No files uploaded yet
    </div>
  );

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      {files.map(f => (
        <div key={f.name} style={{
          display: 'flex', alignItems: 'center', gap: 12,
          padding: '10px 14px', background: 'var(--bg-surface)',
          borderRadius: 'var(--r-sm)', border: '1px solid var(--border-subtle)',
        }}>
          <span style={{ fontSize: 18 }}>📄</span>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-high)',
              overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {f.name}
            </div>
            <div style={{ fontSize: 11, color: 'var(--text-low)', marginTop: 2 }}>
              {(f.size / 1024 / 1024).toFixed(2)} MB · {new Date(f.uploadedAt).toLocaleString()}
            </div>
          </div>
          <button
            onClick={() => onDelete(f.name)}
            style={{
              background: 'none', border: 'none', cursor: 'pointer',
              color: 'var(--red)', fontSize: 16, padding: '2px 6px',
              opacity: 0.7, flexShrink: 0,
            }}
            title="Delete"
          >
            🗑
          </button>
        </div>
      ))}
    </div>
  );
}

export default function AdminUpload() {
  const [files, setFiles]       = useState([]);
  const [uploading, setUploading] = useState(false);
  const [feedback, setFeedback] = useState(null);

  function loadFiles() {
    apiFetch('/api/admin/training-logs')
      .then(r => r.json())
      .then(setFiles)
      .catch(() => {});
  }

  useEffect(() => { loadFiles(); }, []);

  async function handleFile(file) {
    setUploading(true);
    setFeedback(null);
    try {
      const token = localStorage.getItem('soc-auth-token');
      const form = new FormData();
      form.append('file', file);
      const res = await fetch('/api/admin/training-logs', {
        method: 'POST',
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        body: form,
      });
      const data = await res.json();
      if (!res.ok) setFeedback({ ok: false, msg: data.error });
      else { setFeedback({ ok: true, msg: `"${file.name}" uploaded successfully.` }); loadFiles(); }
    } catch (err) {
      setFeedback({ ok: false, msg: err.message });
    }
    setUploading(false);
  }

  async function handleDelete(name) {
    if (!window.confirm(`Delete "${name}"?`)) return;
    await apiFetch(`/api/admin/training-logs/${encodeURIComponent(name)}`, { method: 'DELETE' });
    loadFiles();
  }

  return (
    <div className="inv-page">
      <div className="inv-header">
        <div>
          <h1 className="inv-title">Upload Training Logs</h1>
          <p className="inv-sub">Upload past company network traffic for model retraining</p>
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 24, alignItems: 'start' }}>

        {/* Left — upload */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div className="card" style={{ padding: '20px' }}>
            <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--text-high)', marginBottom: 14 }}>
              Upload a New Log File
            </div>

            <FileDropZone onFile={handleFile} uploading={uploading} />

            {uploading && (
              <div style={{ marginTop: 12, textAlign: 'center', color: 'var(--cyan)', fontSize: 13 }}>
                <div className="spinner" style={{ display: 'inline-block', marginRight: 8 }} />
                Uploading…
              </div>
            )}

            {feedback && (
              <div style={{
                marginTop: 12, padding: '10px 14px', borderRadius: 'var(--r-sm)', fontSize: 12.5,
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

          {/* Expected format */}
          <div className="card" style={{ padding: '16px 20px' }}>
            <div style={{ fontSize: 11, fontWeight: 700, textTransform: 'uppercase',
              letterSpacing: '0.1em', color: 'var(--text-low)', marginBottom: 12 }}>
              Expected Format
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {[
                ['Source_IP / ipv4_src_addr', 'Source address'],
                ['Destination_IP',            'Destination address'],
                ['Attack_Type',               'Label for supervised training'],
                ['IF_SCORE, AE_SCORE, RF_SCORE', 'ML component scores'],
                ['TEMPORAL_SCORE, LOCATION_SCORE', 'Context scores'],
                ['Timestamp',                'Event time'],
              ].map(([col, desc]) => (
                <div key={col} style={{ display: 'flex', gap: 10, alignItems: 'flex-start' }}>
                  <code style={{
                    fontSize: 11, fontFamily: 'var(--mono)', color: 'var(--cyan)',
                    background: 'var(--bg-surface)', padding: '2px 6px',
                    borderRadius: 4, flexShrink: 0,
                  }}>
                    {col}
                  </code>
                  <span style={{ fontSize: 11.5, color: 'var(--text-low)', paddingTop: 1 }}>{desc}</span>
                </div>
              ))}
            </div>

            <div style={{
              marginTop: 14, padding: '10px 12px', borderRadius: 'var(--r-sm)',
              background: 'color-mix(in srgb, var(--cyan) 6%, transparent)',
              border: '1px solid color-mix(in srgb, var(--cyan) 20%, transparent)',
              fontSize: 11.5, color: 'var(--text-mid)', lineHeight: 1.6,
            }}>
              These files will be stored and made available to the data science team for periodic
              model retraining. Uploaded logs are <strong>not</strong> used by the live dashboard.
            </div>
          </div>
        </div>

        {/* Right — file list */}
        <div className="card" style={{ padding: '20px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
            <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--text-high)' }}>
              Uploaded Files
            </div>
            <span style={{
              fontSize: 11, padding: '3px 10px', borderRadius: 99,
              background: 'var(--bg-surface)', color: 'var(--text-low)',
              border: '1px solid var(--border-subtle)',
            }}>
              {files.length} file{files.length !== 1 ? 's' : ''}
            </span>
          </div>
          <FileList files={files} onDelete={handleDelete} />
        </div>

      </div>
    </div>
  );
}
