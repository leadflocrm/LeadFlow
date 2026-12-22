import React, { useState, useEffect, useCallback } from 'react';
import { PhoneCall, Store, Copy, Check, CheckCircle2 } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { API } from '../engage/utils';
import '../engage/engage.css';
import PageSkeleton from '../ui/PageSkeleton';

const PORTALS = [
  { id: 'justdial', name: 'JustDial', how: 'Ask your JustDial account manager to push leads to this URL (“Lead API / URL integration”).' },
  { id: '99acres', name: '99acres', how: 'In 99acres Response Manager → CRM integration, add this URL.' },
  { id: 'magicbricks', name: 'MagicBricks', how: 'Share this URL with MagicBricks support for “Lead push to CRM”.' },
  { id: 'housing', name: 'Housing.com', how: 'Share this URL with your Housing.com account manager.' },
  { id: 'sulekha', name: 'Sulekha', how: 'Share this URL with Sulekha support for lead push.' },
  { id: 'tradeindia', name: 'TradeIndia', how: 'Add in TradeIndia My Inquiry → CRM integration.' },
];

const Copyable = ({ text }) => {
  const [done, setDone] = useState(false);
  return (
    <div className="eg-keyrow">
      <code>{text}</code>
      <button className="eg-btn" onClick={() => { navigator.clipboard?.writeText(text); setDone(true); setTimeout(() => setDone(false), 1500); }}>
        {done ? <Check size={12} /> : <Copy size={12} />} {done ? 'Copied' : 'Copy'}
      </button>
    </div>
  );
};

const IntegrationsSettings = () => {
  const { authFetch } = useAuth();
  const [tel, setTel] = useState(null);
  const [form, setForm] = useState({});
  const [portals, setPortals] = useState(null);
  const [imKey, setImKey] = useState('');
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);
  const [tick, setTick] = useState(0);

  const fetchAll = useCallback(() => Promise.all([authFetch(`${API}/api/settings/telephony`), authFetch(`${API}/api/settings/portals`)]), [authFetch]);
  useEffect(() => {
    let alive = true;
    fetchAll().then(([t, p]) => {
      if (!alive) return;
      if (t.ok) { setTel(t.data); setForm({ ...t.data, apiToken: '' }); }
      if (p.ok) setPortals(p.data);
    });
    return () => { alive = false; };
  }, [fetchAll, tick]);

  const run = async (fn) => { setBusy(true); setMsg(null); try { await fn(); } finally { setBusy(false); setTick(t => t + 1); } };
  const saveTel = () => run(async () => {
    const r = await authFetch(`${API}/api/settings/telephony`, { method: 'POST', body: JSON.stringify(form) });
    setMsg({ ok: r.ok, text: r.data?.message });
  });
  const saveIM = (key) => run(async () => {
    const r = await authFetch(`${API}/api/settings/portals/indiamart`, { method: 'POST', body: JSON.stringify({ key }) });
    setMsg({ ok: r.ok, text: r.data?.message }); if (r.ok) setImKey('');
  });

  if (!tel || !portals) return <PageSkeleton variant="form" />;
  const f = (k) => ({ value: form[k] ?? '', onChange: e => setForm({ ...form, [k]: e.target.value }) });

  return (
    <div className="eg-page" style={{ padding: 0 }}>
      <div className="eg-head"><div><h1>Calling &amp; lead portals</h1><p>Call leads from the app and pull in enquiries from marketplaces automatically.</p></div></div>
      {msg && <p role="status" style={{ color: msg.ok ? 'var(--app-green)' : 'var(--app-red)' }}>{msg.text}</p>}

      <section className="eg-card" style={{ marginBottom: 20 }}>
        <h2><PhoneCall size={16} /> Calling</h2>
        <p className="eg-task-meta" style={{ marginTop: -4 }}>
          Without setup, the Call button opens your phone’s dialer and asks for the outcome afterwards.
          With <strong>Exotel</strong>, your phone rings first and then connects to the lead: they see the company number, calls are recorded,
          and duration is logged automatically.
        </p>
        <label style={{ display: 'flex', gap: 8, alignItems: 'center', cursor: 'pointer', margin: '8px 0' }}>
          <input type="checkbox" checked={!!form.enabled} onChange={e => setForm({ ...form, enabled: e.target.checked })} /> Call through Exotel
        </label>
        {form.enabled && (
          <div className="eg-form">
            <div className="eg-form-row">
              <label className="eg-label">Account SID<input className="eg-input" {...f('sid')} /></label>
              <label className="eg-label">API key<input className="eg-input" {...f('apiKey')} /></label>
            </div>
            <div className="eg-form-row">
              <label className="eg-label">API token<input className="eg-input" type="password" autoComplete="new-password" {...f('apiToken')} placeholder={tel.hasToken ? '•••••• saved' : ''} /></label>
              <label className="eg-label">Your ExoPhone (caller ID)<input className="eg-input" {...f('callerId')} placeholder="080XXXXXXXX" /></label>
            </div>
            <div className="eg-form-row">
              <label className="eg-label">Region
                <select className="eg-input" {...f('subdomain')}>
                  <option value="api.exotel.com">Singapore (api.exotel.com)</option>
                  <option value="api.in.exotel.com">Mumbai (api.in.exotel.com)</option>
                </select>
              </label>
              <label style={{ display: 'flex', gap: 8, alignItems: 'center', cursor: 'pointer', marginTop: 18 }}>
                <input type="checkbox" checked={form.recording !== false} onChange={e => setForm({ ...form, recording: e.target.checked })} /> Record calls
              </label>
            </div>
            <p className="eg-task-meta">Find these in Exotel → Settings → API. If you record calls, tell customers at the start of the call.</p>
          </div>
        )}
        {tel.teamWithoutPhone.length > 0 && form.enabled && (
          <p className="eg-task-meta late">No mobile number yet for: {tel.teamWithoutPhone.join(', ')}. They can add it on My Day, or you can in Team.</p>
        )}
        <button className="eg-btn primary" onClick={saveTel} disabled={busy}>Save</button>
      </section>

      <section className="eg-card">
        <h2><Store size={16} /> Lead portals</h2>

        <div className="eg-section-label">IndiaMART (automatic sync)</div>
        {portals.indiamart.connected ? (
          <>
            <p style={{ margin: '4px 0' }}><CheckCircle2 size={15} style={{ color: 'var(--app-green)', verticalAlign: -3, marginRight: 6 }} />Connected. New enquiries are pulled every 10 minutes.
              {portals.indiamart.syncedUntil && <span className="eg-task-meta"> Last sync: {new Date(portals.indiamart.syncedUntil).toLocaleString()}</span>}</p>
            {portals.indiamart.error && <p className="eg-task-meta late">Last error: {portals.indiamart.error}</p>}
            <button className="eg-btn" onClick={() => saveIM('')} disabled={busy}>Disconnect</button>
          </>
        ) : (
          <div className="eg-form">
            <p className="eg-task-meta" style={{ margin: 0 }}>In IndiaMART Seller → Lead Manager → Settings → <em>Import/Export Leads → CRM key</em>, generate a key and paste it here.</p>
            <div className="eg-keyrow">
              <input className="eg-input" value={imKey} onChange={e => setImKey(e.target.value)} placeholder="IndiaMART CRM key" aria-label="IndiaMART CRM key" />
              <button className="eg-btn primary" onClick={() => saveIM(imKey.trim())} disabled={busy || imKey.trim().length < 10}>Connect</button>
            </div>
          </div>
        )}

        <div className="eg-section-label" style={{ marginTop: 20 }}>Other portals (lead push URL)</div>
        <p className="eg-task-meta" style={{ marginTop: 0 }}>Each portal sends new enquiries to its own URL. Common field names (name, mobile, email, city, requirement…) are recognised automatically; duplicates are merged.</p>
        {portals.captureKey ? PORTALS.map(p => (
          <div key={p.id} style={{ marginBottom: 12 }}>
            <div className="eg-task-title">{p.name}</div>
            <div className="eg-task-meta">{p.how}</div>
            <Copyable text={`${API}/webhook/portal/${p.id}/${portals.captureKey}`} />
          </div>
        )) : <p className="eg-task-meta">Open Settings → Lead Capture once to generate your key.</p>}
      </section>
    </div>
  );
};

export default IntegrationsSettings;
