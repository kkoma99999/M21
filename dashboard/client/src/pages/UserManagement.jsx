import { useState, useEffect } from 'react';
import { apiFetch } from '../utils/api.js';

const ROLE_BADGE = {
  admin:   'badge badge-critical',
  analyst: 'badge badge-yellow',
};

function Modal({ title, onClose, children }) {
  return (
    <div style={{
      position: 'fixed', inset: 0, zIndex: 100,
      background: 'rgba(6,7,9,0.85)', backdropFilter: 'blur(4px)',
      display: 'flex', alignItems: 'center', justifyContent: 'center',
    }}>
      <div style={{
        background: 'var(--bg-card)', border: '1px solid var(--border-strong)',
        width: '100%', maxWidth: 440, padding: '28px 32px',
      }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 }}>
          <span style={{ fontFamily: 'var(--condensed)', fontSize: 14, fontWeight: 800, letterSpacing: '0.08em', textTransform: 'uppercase', color: 'var(--text-high)' }}>
            {title}
          </span>
          <button onClick={onClose} style={{ background: 'none', border: 'none', color: 'var(--text-low)', fontSize: 18, cursor: 'pointer', lineHeight: 1 }}>✕</button>
        </div>
        {children}
      </div>
    </div>
  );
}

function UserForm({ initial, onSave, onClose, isCreate }) {
  const [form, setForm] = useState({
    username: initial?.username || '',
    password: '',
    role:     initial?.role || 'analyst',
    email:    initial?.email || '',
  });
  const [error, setError] = useState('');
  const [busy,  setBusy]  = useState(false);

  const set = (k, v) => setForm(f => ({ ...f, [k]: v }));

  async function submit(e) {
    e.preventDefault();
    setError(''); setBusy(true);
    try {
      await onSave(form);
      onClose();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  const fieldStyle = {
    width: '100%', background: 'var(--bg-elevated)', border: '1px solid var(--border)',
    color: 'var(--text-high)', fontFamily: 'var(--mono)', fontSize: 12,
    padding: '8px 10px', outline: 'none', boxSizing: 'border-box',
  };
  const labelStyle = {
    display: 'block', fontFamily: 'var(--mono)', fontSize: 10, fontWeight: 600,
    letterSpacing: '0.10em', color: 'var(--text-mid)', marginBottom: 5,
    textTransform: 'uppercase',
  };

  return (
    <form onSubmit={submit} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      {error && (
        <div style={{ fontFamily: 'var(--mono)', fontSize: 11, color: 'var(--red)', padding: '6px 10px', border: '1px solid var(--red)', background: 'rgba(255,23,68,0.06)' }}>
          ERR: {error}
        </div>
      )}

      <div>
        <label style={labelStyle}>Username</label>
        <input style={fieldStyle} value={form.username} onChange={e => set('username', e.target.value)}
          disabled={!isCreate} required />
      </div>

      <div>
        <label style={labelStyle}>{isCreate ? 'Password' : 'New Password (leave blank to keep)'}</label>
        <input style={fieldStyle} type="password" value={form.password} onChange={e => set('password', e.target.value)}
          required={isCreate} placeholder={isCreate ? 'min 8 chars' : 'unchanged'} />
      </div>

      <div>
        <label style={labelStyle}>Role</label>
        <select style={{ ...fieldStyle, cursor: 'pointer' }} value={form.role} onChange={e => set('role', e.target.value)}>
          <option value="analyst">analyst</option>
          <option value="admin">admin</option>
        </select>
      </div>

      <div>
        <label style={labelStyle}>Email (optional)</label>
        <input style={fieldStyle} type="email" value={form.email} onChange={e => set('email', e.target.value)} placeholder="user@example.com" />
      </div>

      <div style={{ display: 'flex', gap: 10, marginTop: 6 }}>
        <button type="submit" disabled={busy} className="btn" style={{ flex: 1, padding: '9px', fontSize: 12 }}>
          {busy ? 'Saving…' : (isCreate ? '▶ Create User' : '▶ Save Changes')}
        </button>
        <button type="button" onClick={onClose} style={{
          padding: '9px 16px', background: 'none', border: '1px solid var(--border)',
          color: 'var(--text-mid)', fontFamily: 'var(--condensed)', fontSize: 12,
          fontWeight: 700, letterSpacing: '0.08em', cursor: 'pointer',
        }}>
          Cancel
        </button>
      </div>
    </form>
  );
}

export default function UserManagement() {
  const [users,   setUsers]   = useState([]);
  const [loading, setLoading] = useState(true);
  const [error,   setError]   = useState('');
  const [modal,   setModal]   = useState(null); // null | 'create' | { user }
  const [confirm, setConfirm] = useState(null); // null | username

  async function load() {
    try {
      setError('');
      const res = await apiFetch('/api/users');
      setUsers(await res.json());
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { load(); }, []);

  async function createUser(form) {
    const res = await apiFetch('/api/users', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(form),
    });
    if (!res.ok) { const d = await res.json(); throw new Error(d.error || 'Failed'); }
    await load();
  }

  async function updateUser(username, form) {
    const body = { role: form.role, email: form.email };
    if (form.password) body.password = form.password;
    const res = await apiFetch(`/api/users/${username}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    if (!res.ok) { const d = await res.json(); throw new Error(d.error || 'Failed'); }
    await load();
  }

  async function toggleEnabled(user) {
    const res = await apiFetch(`/api/users/${user.username}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ enabled: !user.enabled }),
    });
    if (!res.ok) { const d = await res.json(); setError(d.error || 'Failed'); return; }
    await load();
  }

  async function deleteUser(username) {
    const res = await apiFetch(`/api/users/${username}`, { method: 'DELETE' });
    if (!res.ok) { const d = await res.json(); setError(d.error || 'Failed'); return; }
    setConfirm(null);
    await load();
  }

  const DAY_LABELS = ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];

  return (
    <div className="dashboard">
      <div className="section-div">
        <span className="section-div-num">UC10</span>
        <span className="section-div-label">User Management</span>
        <span className="section-div-line" />
      </div>

      {error && (
        <div style={{ fontFamily: 'var(--mono)', fontSize: 11, color: 'var(--red)', marginBottom: 16, padding: '8px 12px', border: '1px solid var(--red)', background: 'rgba(255,23,68,0.06)' }}>
          ERR: {error}
        </div>
      )}

      <div className="card" style={{ marginBottom: 24 }}>
        <div className="card-head">
          <span className="card-title">Operator Accounts</span>
          <button className="btn" style={{ padding: '4px 12px', fontSize: 11 }} onClick={() => setModal('create')}>
            + New User
          </button>
        </div>

        {loading ? (
          <div style={{ padding: '40px 0', textAlign: 'center' }}>
            <div className="spinner" style={{ margin: '0 auto' }} />
          </div>
        ) : (
          <div className="tbl-scroll">
            <table className="tbl">
              <thead>
                <tr>
                  <th>ID</th>
                  <th>Username</th>
                  <th>Role</th>
                  <th>Email</th>
                  <th>Status</th>
                  <th>Created</th>
                  <th>Last Login</th>
                  <th style={{ width: 130 }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {users.map(u => (
                  <tr key={u.id} style={{ opacity: u.enabled ? 1 : 0.45 }}>
                    <td style={{ color: 'var(--text-low)', fontFamily: 'var(--mono)', fontSize: 11 }}>{u.id}</td>
                    <td style={{ fontFamily: 'var(--condensed)', fontWeight: 800, fontSize: 13, letterSpacing: '0.04em', color: 'var(--text-high)', textTransform: 'uppercase' }}>
                      {u.username}
                    </td>
                    <td><span className={ROLE_BADGE[u.role] || 'badge badge-normal'}>{u.role}</span></td>
                    <td style={{ color: 'var(--text-mid)', fontSize: 11 }}>{u.email || '—'}</td>
                    <td>
                      <span className={u.enabled ? 'badge badge-normal' : 'badge'} style={u.enabled ? {} : { background: 'rgba(255,255,255,0.04)', color: 'var(--text-low)' }}>
                        {u.enabled ? 'ACTIVE' : 'DISABLED'}
                      </span>
                    </td>
                    <td style={{ color: 'var(--text-low)', fontSize: 11 }}>{u.created_at?.split('T')[0] || '—'}</td>
                    <td style={{ color: 'var(--text-low)', fontSize: 11 }}>{u.last_login ? u.last_login.split('T')[0] : '—'}</td>
                    <td>
                      <div style={{ display: 'flex', gap: 6 }}>
                        <button className="btn" style={{ padding: '3px 8px', fontSize: 10 }} onClick={() => setModal({ user: u })}>
                          Edit
                        </button>
                        <button
                          onClick={() => toggleEnabled(u)}
                          style={{
                            padding: '3px 8px', fontSize: 10, cursor: 'pointer',
                            background: 'none', border: '1px solid var(--border)',
                            color: u.enabled ? 'var(--amber)' : 'var(--green)',
                            fontFamily: 'var(--condensed)', fontWeight: 700, letterSpacing: '0.06em',
                          }}
                        >
                          {u.enabled ? 'Disable' : 'Enable'}
                        </button>
                        {u.username !== 'admin' && (
                          <button
                            onClick={() => setConfirm(u.username)}
                            style={{
                              padding: '3px 8px', fontSize: 10, cursor: 'pointer',
                              background: 'none', border: '1px solid var(--border)',
                              color: 'var(--red)', fontFamily: 'var(--condensed)',
                              fontWeight: 700, letterSpacing: '0.06em',
                            }}
                          >
                            Del
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Create modal */}
      {modal === 'create' && (
        <Modal title="Create New User" onClose={() => setModal(null)}>
          <UserForm isCreate onSave={createUser} onClose={() => setModal(null)} />
        </Modal>
      )}

      {/* Edit modal */}
      {modal?.user && (
        <Modal title={`Edit — ${modal.user.username}`} onClose={() => setModal(null)}>
          <UserForm
            initial={modal.user}
            onSave={(form) => updateUser(modal.user.username, form)}
            onClose={() => setModal(null)}
          />
        </Modal>
      )}

      {/* Delete confirmation */}
      {confirm && (
        <Modal title="Confirm Delete" onClose={() => setConfirm(null)}>
          <div style={{ fontFamily: 'var(--mono)', fontSize: 12, color: 'var(--text-mid)', marginBottom: 20, lineHeight: 1.7 }}>
            Permanently delete user <span style={{ color: 'var(--red)', fontWeight: 700 }}>{confirm}</span>?
            <br />This action cannot be undone.
          </div>
          <div style={{ display: 'flex', gap: 10 }}>
            <button
              onClick={() => deleteUser(confirm)}
              style={{
                flex: 1, padding: '9px', background: 'var(--red)', border: 'none',
                color: '#fff', fontFamily: 'var(--condensed)', fontSize: 13,
                fontWeight: 800, letterSpacing: '0.10em', cursor: 'pointer',
              }}
            >
              ▶ DELETE
            </button>
            <button
              onClick={() => setConfirm(null)}
              style={{
                padding: '9px 20px', background: 'none', border: '1px solid var(--border)',
                color: 'var(--text-mid)', fontFamily: 'var(--condensed)', fontSize: 12,
                fontWeight: 700, letterSpacing: '0.08em', cursor: 'pointer',
              }}
            >
              Cancel
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
}
