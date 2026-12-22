import React, { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { Globe, RefreshCw, Link2, Unlink } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import MetaRoiSettings from './MetaRoiSettings';
import './MetaAdsSettings.css';
import '../engage/engage.css';
import PageSkeleton from '../ui/PageSkeleton';

const API = import.meta.env.VITE_API_URL || 'http://localhost:5050';

const MetaAdsSettings = () => {
  const { authFetch } = useAuth();
  const [st, setSt] = useState(null);
  const [pages, setPages] = useState([]);
  const [pageId, setPageId] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);

  const load = useCallback(async () => {
    const r = await authFetch(`${API}/api/settings/meta`);
    if (r.ok) setSt(r.data);
  }, [authFetch]);

  useEffect(() => { load(); }, [load]);

  // After Facebook login, list the Pages the manager can use.
  useEffect(() => {
    if (st?.connected && !st.pageId) {
      authFetch(`${API}/api/meta/pages`).then(r => { if (r.ok) setPages(r.data || []); });
    }
  }, [st?.connected, st?.pageId, authFetch]);

  const run = async (fn) => {
    setBusy(true); setMsg(null);
    try { await fn(); } finally { setBusy(false); }
  };

  const connect = () => run(async () => {
    const r = await authFetch(`${API}/api/meta/auth-url`);
    if (!r.ok) return setMsg({ ok: false, text: r.data?.message || 'Could not start connection.' });
    sessionStorage.setItem('meta_oauth_state', r.data.state);
    window.location.href = r.data.url;
  });

  const connectPage = () => run(async () => {
    const r = await authFetch(`${API}/api/meta/connect-page`, { method: 'POST', body: JSON.stringify({ pageId }) });
    if (!r.ok) return setMsg({ ok: false, text: r.data?.message || 'Could not connect Page.' });
    await authFetch(`${API}/api/meta/forms/sync`, { method: 'POST' });
    setMsg({ ok: true, text: r.data.message });
    load();
  });

  const syncForms = () => run(async () => {
    const r = await authFetch(`${API}/api/meta/forms/sync`, { method: 'POST' });
    setMsg(r.ok ? { ok: true, text: `Found ${r.data.synced} lead forms.` } : { ok: false, text: r.data?.message || 'Sync failed.' });
    load();
  });

  const toggleForm = async (f) => {
    await authFetch(`${API}/api/meta/forms/${f.form_id}`, { method: 'PATCH', body: JSON.stringify({ isActive: !f.is_active }) });
    load();
  };

  const disconnect = () => {
    if (!window.confirm('Disconnect Facebook? New Meta leads will stop arriving.')) return;
    run(async () => { await authFetch(`${API}/api/meta/disconnect`, { method: 'POST' }); load(); });
  };

  if (!st) return <PageSkeleton variant="form" rows={3} />;

  return (
    <div className="meta-container">
      <div className="meta-section-header">
        <div className="meta-title-group">
          <div className="meta-icon-box"><Globe size={24} /></div>
          <div>
            <h2 className="meta-title">Meta Connection</h2>
            <p className="meta-subtitle">Connect Facebook once to create ads and receive their leads in the CRM. <Link to="/app/ads">Go to your ads</Link></p>
          </div>
        </div>
        {st.connected && (
          <button className="eg-btn" style={{ color: 'var(--app-red)' }} onClick={disconnect} disabled={busy}><Unlink size={14} /> Disconnect</button>
        )}
      </div>

      {msg && <p role="status" style={{ color: msg.ok ? '#4ade80' : '#f87171' }}>{msg.text}</p>}
      {st.tokenExpired && <p style={{ color: 'var(--app-amber)' }}>Your Facebook connection expired. Please reconnect.</p>}

      {/* Step 1: connect Facebook */}
      {(!st.connected || st.tokenExpired) && (
        <div className="meta-form">
          <p>Sign in with the Facebook account that manages your Page and ad account.</p>
          <button className="meta-save-btn" onClick={connect} disabled={busy}><Link2 size={16} /> Connect Facebook</button>
        </div>
      )}

      {/* Step 2: choose Page */}
      {st.connected && !st.pageId && (
        <div className="meta-form">
          <label className="meta-label">Choose the Facebook Page that runs your lead ads</label>
          <select className="meta-input" value={pageId} onChange={e => setPageId(e.target.value)}>
            <option value="">Select a Page…</option>
            {pages.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
          {pages.length === 0 && <p className="meta-hint">No Pages found. Make sure you granted access to your Page when connecting.</p>}
          <button className="meta-save-btn" onClick={connectPage} disabled={!pageId || busy}>Use this Page</button>
        </div>
      )}

      {/* Step 3: forms */}
      {st.connected && st.pageId && (
        <div className="meta-form">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div>
              <strong>{st.pageName}</strong>
              <span className="meta-live"><span className="meta-live-dot" /> Receiving leads</span>
            </div>
            <button className="meta-guide-btn" onClick={syncForms} disabled={busy}><RefreshCw size={14} /> Refresh forms</button>
          </div>

          {st.forms.length === 0 ? (
            <p className="meta-hint">No lead forms found on this Page yet. You can create one while making an ad.</p>
          ) : (
            <table className="team-table" style={{ width: '100%' }}>
              <thead><tr><th>Lead form</th><th>Import leads</th></tr></thead>
              <tbody>
                {st.forms.map(f => (
                  <tr key={f.form_id}>
                    <td>{f.form_name}</td>
                    <td>
                      <label style={{ cursor: 'pointer' }}>
                        <input type="checkbox" checked={!!f.is_active} onChange={() => toggleForm(f)} /> {f.is_active ? 'On' : 'Off'}
                      </label>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          <p className="meta-hint">New leads are scored, auto-assigned and can start your sequences exactly like manually added leads.</p>
        </div>
      )}
      {st.connected && !st.tokenExpired && <MetaRoiSettings />}
    </div>
  );
};

export default MetaAdsSettings;
