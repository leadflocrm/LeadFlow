import React, { useState } from 'react';
import { Plus, X } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { API } from '../engage/utils';

const LeadFormDialog = ({ onClose, onCreated }) => {
  const { authFetch } = useAuth();
  const [f, setF] = useState({ name: '', privacyUrl: '', websiteUrl: '', askEmail: true, questions: [] });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const set = (patch) => setF(x => ({ ...x, ...patch }));
  const setQ = (i, v) => set({ questions: f.questions.map((q, j) => (j === i ? v : q)) });

  const save = async (e) => {
    e.preventDefault(); setBusy(true); setErr('');
    const r = await authFetch(`${API}/api/meta/ads/forms`, { method: 'POST', body: JSON.stringify(f) }).catch(() => ({ ok: false }));
    setBusy(false);
    if (!r.ok) return setErr(r.data?.message || 'Could not create the form.');
    onCreated(r.data);
  };

  return (
    <div className="eg-overlay" onMouseDown={e => e.target === e.currentTarget && onClose()}>
      <form className="eg-dialog" onSubmit={save} role="dialog" aria-modal="true" aria-labelledby="lf-h">
        <h3 id="lf-h">New lead form</h3>
        <p className="sub">People fill this in without leaving Facebook or Instagram. It asks for name and phone; Meta doesn’t allow editing a form later.</p>
        <div className="eg-form">
          <label className="eg-label">Form name (only you see it)<input className="eg-input" value={f.name} onChange={e => set({ name: e.target.value })} maxLength={200} required /></label>
          <label className="ads-check"><input type="checkbox" checked={f.askEmail} onChange={e => set({ askEmail: e.target.checked })} /> Also ask for email</label>
          {f.questions.map((q, i) => (
            <div className="ads-qrow" key={i}>
              <input className="eg-input" value={q} onChange={e => setQ(i, e.target.value)} placeholder="e.g. What is your budget?" aria-label={`Question ${i + 1}`} maxLength={200} />
              <button type="button" className="eg-btn ghost" onClick={() => set({ questions: f.questions.filter((_, j) => j !== i) })} aria-label={`Remove question ${i + 1}`}><X size={14} /></button>
            </div>
          ))}
          {f.questions.length < 5 && <div><button type="button" className="eg-btn" onClick={() => set({ questions: [...f.questions, ''] })}><Plus size={14} /> Add a question</button></div>}
          <label className="eg-label">Privacy policy link (required by Meta)<input className="eg-input" type="url" value={f.privacyUrl} onChange={e => set({ privacyUrl: e.target.value })} placeholder="https://yourcompany.com/privacy" required /></label>
          <label className="eg-label">Website to offer after they submit (optional)<input className="eg-input" type="url" value={f.websiteUrl} onChange={e => set({ websiteUrl: e.target.value })} placeholder="https://yourcompany.com" /></label>
        </div>
        {err && <p role="alert" className="ads-err">{err}</p>}
        <div className="eg-dialog-foot">
          <button type="button" className="eg-btn" onClick={onClose}>Cancel</button>
          <button className="eg-btn primary" disabled={busy}>{busy ? 'Creating…' : 'Create form'}</button>
        </div>
      </form>
    </div>
  );
};

export default LeadFormDialog;
