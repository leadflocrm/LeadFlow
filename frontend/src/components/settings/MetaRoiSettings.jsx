import React, { useState, useEffect, useCallback } from 'react';
import { DollarSign, Send, RefreshCw } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { API } from '../engage/utils';
import '../engage/engage.css';

// Ad spend import + Conversions API for CRM. Shown on the Meta settings page once connected.
const MetaRoiSettings = () => {
  const { authFetch } = useAuth();
  const [ads, setAds] = useState(null);
  const [adsErr, setAdsErr] = useState('');
  const [pick, setPick] = useState('');
  const [capi, setCapi] = useState(null);
  const [form, setForm] = useState({ enabled: false, datasetId: '', accessToken: '' });
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);
  const [tick, setTick] = useState(0);

  const fetchAll = useCallback(() => Promise.all([
    authFetch(`${API}/api/meta/ad-accounts`), authFetch(`${API}/api/settings/capi`),
  ]), [authFetch]);

  useEffect(() => {
    let alive = true;
    fetchAll().then(([a, c]) => {
      if (!alive) return;
      if (a.ok) { setAds(a.data); setPick(a.data.selected || ''); setAdsErr(''); } else setAdsErr(a.data?.message || 'Could not load ad accounts.');
      if (c.ok) { setCapi(c.data); setForm({ enabled: c.data.enabled, datasetId: c.data.datasetId, accessToken: '' }); }
    });
    return () => { alive = false; };
  }, [fetchAll, tick]);

  const run = async (fn) => { setBusy(true); setMsg(null); try { await fn(); } finally { setBusy(false); setTick(t => t + 1); } };

  const chooseAccount = () => run(async () => {
    const r = await authFetch(`${API}/api/meta/ad-account`, { method: 'POST', body: JSON.stringify({ adAccountId: pick }) });
    setMsg({ ok: r.ok, text: r.data?.message });
  });
  const syncNow = () => run(async () => {
    const r = await authFetch(`${API}/api/meta/spend/sync`, { method: 'POST' });
    setMsg({ ok: r.ok, text: r.data?.message });
  });
  const saveCapi = () => run(async () => {
    const r = await authFetch(`${API}/api/settings/capi`, { method: 'POST', body: JSON.stringify(form) });
    setMsg({ ok: r.ok, text: r.data?.message });
  });

  return (
    <>
      {msg && <p role="status" style={{ color: msg.ok ? 'var(--app-green)' : 'var(--app-red)' }}>{msg.text}</p>}

      <section className="eg-card" style={{ marginTop: 20 }}>
        <h2><DollarSign size={16} /> Ad spend</h2>
        <p style={{ color: 'var(--app-muted)', marginTop: -4 }}>Import daily campaign spend so Marketing ROI can show cost per lead, cost per sale and return on ad spend. Refreshes every hour.</p>
        {adsErr ? <p style={{ color: 'var(--app-amber)' }}>{adsErr}</p> : !ads ? <p>Loading…</p> : (
          <div className="eg-form">
            <label className="eg-label">Ad account
              <select className="eg-input" value={pick} onChange={e => setPick(e.target.value)}>
                <option value="">Select an ad account…</option>
                {ads.accounts.map(a => <option key={a.id} value={a.id}>{a.name} ({a.currency}){a.active ? '' : ' — inactive'}</option>)}
              </select>
            </label>
            <div className="eg-actions">
              <button className="eg-btn primary" onClick={chooseAccount} disabled={!pick || pick === ads.selected || busy}>Use this account</button>
              {ads.selected && <button className="eg-btn" onClick={syncNow} disabled={busy}><RefreshCw size={14} /> Sync now</button>}
            </div>
            {ads.selected && (
              <p style={{ margin: 0, fontSize: 13, color: ads.error ? 'var(--app-red)' : 'var(--app-muted)' }}>
                {ads.error ? `Last sync failed: ${ads.error}` : ads.syncedAt ? `Last synced ${new Date(ads.syncedAt).toLocaleString()}` : 'Not synced yet.'}
              </p>
            )}
          </div>
        )}
      </section>

      <section className="eg-card" style={{ marginTop: 20 }}>
        <h2><Send size={16} /> Teach Meta which leads become customers</h2>
        <p style={{ color: 'var(--app-muted)', marginTop: -4 }}>
          When a Meta lead changes status here (e.g. Qualified, Won), we send that to Meta's Conversions API so your ads can
          optimise for real customers instead of form fills. Only leads that came from Meta lead forms are sent; data is hashed.
        </p>
        {!capi ? <p>Loading…</p> : (
          <div className="eg-form">
            <label style={{ display: 'flex', gap: 8, alignItems: 'center', cursor: 'pointer' }}>
              <input type="checkbox" checked={form.enabled} onChange={e => setForm({ ...form, enabled: e.target.checked })} />
              Send lead status changes to Meta
            </label>
            <div className="eg-form-row">
              <label className="eg-label">Dataset (Pixel) ID
                <input className="eg-input" value={form.datasetId} onChange={e => setForm({ ...form, datasetId: e.target.value })} placeholder="1234567890" inputMode="numeric" />
              </label>
              <label className="eg-label">Access token
                <input className="eg-input" type="password" autoComplete="new-password" value={form.accessToken}
                  onChange={e => setForm({ ...form, accessToken: e.target.value })} placeholder={capi.hasToken ? '•••••• saved' : 'From Events Manager'} />
              </label>
            </div>
            <p style={{ margin: 0, fontSize: 13, color: 'var(--app-muted)' }}>
              Events Manager → your dataset → Settings → <em>Conversions API</em> → Generate access token. Then, in Events Manager, map your
              CRM statuses to the funnel stages Meta should optimise for. Meta recommends 200+ leads a month for this to work well.
            </p>
            <div><button className="eg-btn primary" onClick={saveCapi} disabled={busy}>Save</button></div>
            <p style={{ margin: 0, fontSize: 13 }}>
              Last 7 days: <strong>{capi.last7Days.sent}</strong> sent · <strong>{capi.last7Days.pending}</strong> waiting ·{' '}
              <strong style={{ color: capi.last7Days.failed ? 'var(--app-red)' : undefined }}>{capi.last7Days.failed}</strong> failed
              {capi.lastError && <span style={{ color: 'var(--app-red)' }}> — {capi.lastError}</span>}
            </p>
          </div>
        )}
      </section>
    </>
  );
};

export default MetaRoiSettings;
