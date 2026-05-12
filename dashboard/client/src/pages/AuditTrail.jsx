import { useState, useEffect, useCallback } from 'react';
import { apiFetch } from '../utils/api.js';

const ACTION_STYLE = {
  login:                { color: 'var(--green)',    badge: 'badge badge-normal'    },
  logout:               { color: 'var(--text-mid)', badge: 'badge'                 },
  investigation_update: { color: 'var(--amber)',    badge: 'badge badge-yellow'    },
  create_user:          { color: 'var(--green)',    badge: 'badge badge-normal'    },
  update_user:          { color: 'var(--amber)',    badge: 'badge badge-yellow'    },
  delete_user:          { color: 'var(--red)',      badge: 'badge badge-critical'  },
};

export default function AuditTrail() {
  const [entries,  setEntries]  = useState([]);
  const [loading,  setLoading]  = useState(true);
  const [error,    setError]    = useState('');
  const [action,   setAction]   = useState('');
  const [actor,    setActor]    = useState('');
  const [limit,    setLimit]    = useState(200);

  const load = useCallback(async () => {
    try {
      setError('');
      const params = new URLSearchParams({ limit });
      if (action) params.set('action', action);
      if (actor)  params.set('actor',  actor);
      const res = await apiFetch(`/api/audit?${params}`);
      setEntries(await res.json());
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, [action, actor, limit]);

  useEffect(() => { load(); }, [load]);

  const inputStyle = {
    background: 'var(--bg-elevated)', border: '1px solid var(--border)',
    color: 'var(--text-high)', fontFamily: 'var(--mono)', fontSize: 11,
    padding: '6px 10px', outline: 'none', width: 160,
  };

  return (
    <div className="dashboard">
      <div className="section-div">
        <span className="section-div-num">08</span>
        <span className="section-div-label">Audit Trail</span>
        <span className="section-div-line" />
      </div>

      {error && (
        <div style={{ fontFamily: 'var(--mono)', fontSize: 11, color: 'var(--red)', marginBottom: 16, padding: '8px 12px', border: '1px solid var(--red)', background: 'rgba(255,23,68,0.06)' }}>
          ERR: {error}
        </div>
      )}

      <div className="card">
        <div className="card-head">
          <span className="card-title">Action Log</span>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            <select value={action} onChange={e => setAction(e.target.value)} style={{ ...inputStyle, width: 180, cursor: 'pointer' }}>
              <option value="">All Actions</option>
              <option value="login">login</option>
              <option value="logout">logout</option>
              <option value="investigation_update">investigation_update</option>
              <option value="create_user">create_user</option>
              <option value="update_user">update_user</option>
              <option value="delete_user">delete_user</option>
            </select>
            <input
              style={inputStyle}
              placeholder="Filter by actor…"
              value={actor}
              onChange={e => setActor(e.target.value)}
            />
            <select value={limit} onChange={e => setLimit(Number(e.target.value))} style={{ ...inputStyle, width: 90, cursor: 'pointer' }}>
              <option value={100}>100</option>
              <option value={200}>200</option>
              <option value={500}>500</option>
              <option value={1000}>1000</option>
            </select>
            <button className="btn" style={{ padding: '5px 12px', fontSize: 11 }} onClick={load}>
              Refresh
            </button>
          </div>
        </div>

        {loading ? (
          <div style={{ padding: '40px 0', textAlign: 'center' }}><div className="spinner" style={{ margin: '0 auto' }} /></div>
        ) : entries.length === 0 ? (
          <div style={{ padding: '32px 0', textAlign: 'center', fontFamily: 'var(--mono)', fontSize: 11, color: 'var(--text-low)', letterSpacing: '0.08em' }}>
            NO AUDIT ENTRIES MATCH THE CURRENT FILTER
          </div>
        ) : (
          <div className="tbl-scroll">
            <table className="tbl">
              <thead>
                <tr>
                  <th style={{ width: 40 }}>#</th>
                  <th>Timestamp</th>
                  <th>Actor</th>
                  <th>Action</th>
                  <th>Target</th>
                  <th>Status</th>
                  <th>Notes</th>
                </tr>
              </thead>
              <tbody>
                {entries.map(e => (
                  <tr key={e.id}>
                    <td style={{ color: 'var(--text-low)', fontFamily: 'var(--mono)', fontSize: 10 }}>{e.id}</td>
                    <td style={{ color: 'var(--text-mid)', fontSize: 11, whiteSpace: 'nowrap' }}>
                      {e.created_at?.replace('T', ' ').slice(0, 19) || '—'}
                    </td>
                    <td style={{ fontFamily: 'var(--condensed)', fontWeight: 800, fontSize: 13, textTransform: 'uppercase', letterSpacing: '0.04em', color: 'var(--text-high)' }}>
                      {e.actor}
                    </td>
                    <td>
                      <span className={(ACTION_STYLE[e.action] || {}).badge || 'badge'} style={{ fontSize: 9 }}>
                        {e.action}
                      </span>
                    </td>
                    <td style={{ fontFamily: 'var(--mono)', fontSize: 11, color: 'var(--text-mid)' }}>
                      {e.alert_id !== 'AUTH' && e.alert_id !== 'USER_MGMT' ? e.alert_id : '—'}
                    </td>
                    <td>
                      {e.status ? (
                        <span style={{ fontFamily: 'var(--mono)', fontSize: 10, fontWeight: 600, letterSpacing: '0.06em', color: e.status === 'Closed' ? 'var(--text-low)' : e.status === 'In Progress' ? 'var(--amber)' : 'var(--text-mid)' }}>
                          {e.status}
                        </span>
                      ) : '—'}
                    </td>
                    <td className="cell-explain" style={{ fontSize: 11 }}>{e.notes || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <div style={{ fontFamily: 'var(--mono)', fontSize: 10, color: 'var(--text-low)', marginTop: 10, letterSpacing: '0.06em' }}>
          {entries.length} entries shown · all timestamps UTC
        </div>
      </div>
    </div>
  );
}
