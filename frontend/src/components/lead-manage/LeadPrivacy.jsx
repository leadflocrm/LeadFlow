import React, { useState, useEffect, useCallback } from 'react';
import { Download, Trash2 } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { API } from '../engage/utils';
import '../engage/engage.css';

const SOURCE = {
  website_form: 'Website form', meta_lead_form: 'Meta lead form', google_lead_form: 'Google lead form', manual: 'Recorded by team',
  unsubscribe_link: 'Unsubscribe link', stop_keyword: 'Replied STOP on WhatsApp', whatsapp_inbound: 'Messaged on WhatsApp', import: 'Import',
};

const ConsentRow = ({ label, out, channel, onChange }) => (
  <div className="eg-task">
    <div className="eg-task-body">
      <div className="eg-task-title">{label}</div>
      <div className={`eg-task-meta ${out ? 'late' : ''}`}>{out ? 'Opted out — no marketing messages' : 'Can be contacted'}</div>
    </div>
    <button className="eg-btn" onClick={() => onChange(channel, out ? 'granted' : 'withdrawn')}>{out ? 'Record new consent' : 'Record opt-out'}</button>
  </div>
);


// Consent status + history, opt-out controls, and (manager) data export / erasure.
const LeadPrivacy = ({ lead, onErased }) => {
  const { authFetch, isAdmin } = useAuth();
  const [p, setP] = useState(null);
  const [msg, setMsg] = useState(null);
  const [erasing, setErasing] = useState(false);
  const [confirm, setConfirm] = useState('');
  const [tick, setTick] = useState(0);

  const fetchP = useCallback(() => authFetch(`${API}/api/leads/${lead.id}/privacy`), [authFetch, lead.id]);
  useEffect(() => {
    let alive = true;
    fetchP().then(r => { if (alive && r.ok) setP(r.data); });
    return () => { alive = false; };
  }, [fetchP, tick]);

  const change = async (channel, action) => {
    const r = await authFetch(`${API}/api/leads/${lead.id}/consent`, { method: 'POST', body: JSON.stringify({ channel, action }) });
    setMsg({ ok: r.ok, text: r.data?.message }); setTick(t => t + 1);
  };

  const exportData = async () => {
    const r = await authFetch(`${API}/api/leads/${lead.id}/export`);
    if (!r.ok) return setMsg({ ok: false, text: r.data?.message || 'Export failed.' });
    const blob = new Blob([JSON.stringify(r.data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = Object.assign(document.createElement('a'), { href: url, download: `${(lead.name || 'lead').replace(/\W+/g, '-')}-data.json` });
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const erase = async () => {
    const r = await authFetch(`${API}/api/leads/${lead.id}/erase`, { method: 'POST', body: JSON.stringify({ confirm }) });
    if (!r.ok) return setMsg({ ok: false, text: r.data?.message });
    onErased?.(r.data.message);
  };

  if (!p) return <p className="eg-empty">Loading…</p>;
  return (
    <div>
      {msg && <p role="status" style={{ color: msg.ok ? 'var(--app-green)' : 'var(--app-red)' }}>{msg.text}</p>}
      <div className="eg-section-label">Consent</div>
      <p className="eg-task-meta">
        {p.consent_at ? `Agreed ${new Date(p.consent_at).toLocaleString()} via ${SOURCE[p.consent_source] || p.consent_source}` : 'No consent recorded.'}
        {p.consent_text && <><br />“{p.consent_text}”</>}
      </p>
      <ConsentRow label="WhatsApp" out={p.whatsapp_opt_out} channel="whatsapp" onChange={change} />
      <ConsentRow label="Email" out={p.email_opt_out} channel="email" onChange={change} />

      {p.events.length > 0 && (<>
        <div className="eg-section-label">History</div>
        {p.events.map((e, i) => (
          <div key={i} className="eg-task-meta" style={{ padding: '4px 0' }}>
            {new Date(e.created_at).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })} · {e.action === 'granted' ? '✔ Agreed' : '✖ Withdrew'} ({e.channel}) · {SOURCE[e.source] || e.source}
          </div>
        ))}
      </>)}

      {isAdmin && (<>
        <div className="eg-section-label">Data requests</div>
        <div className="eg-actions">
          <button className="eg-btn" onClick={exportData}><Download size={14} /> Download their data</button>
          <button className="eg-btn" style={{ color: 'var(--app-red)' }} onClick={() => setErasing(true)}><Trash2 size={14} /> Erase permanently</button>
        </div>
        {erasing && (
          <div className="eg-card" style={{ marginTop: 10, borderColor: 'var(--app-red)' }}>
            <p style={{ marginTop: 0 }}><strong>This deletes everything about {lead.name}</strong>: details, messages, notes, tasks and history. It cannot be undone.
              They won’t be re-imported from spreadsheets, but can come back if they contact you again.</p>
            <label className="eg-label">Type <strong>{lead.name}</strong> to confirm
              <input className="eg-input" value={confirm} onChange={e => setConfirm(e.target.value)} autoFocus />
            </label>
            <div className="eg-dialog-foot">
              <button className="eg-btn" onClick={() => { setErasing(false); setConfirm(''); }}>Cancel</button>
              <button className="eg-btn primary" style={{ background: 'var(--app-red)', borderColor: 'var(--app-red)' }}
                disabled={confirm.trim().toLowerCase() !== String(lead.name || '').trim().toLowerCase()} onClick={erase}>Erase forever</button>
            </div>
          </div>
        )}
      </>)}
    </div>
  );
};

export default LeadPrivacy;
