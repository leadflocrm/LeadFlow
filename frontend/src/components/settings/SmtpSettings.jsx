import React, { useState, useEffect, useCallback } from 'react';
import { Mail, Save, Send } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { API } from '../engage/utils';
import './SmtpSettings.css';

const PROVIDERS = [
  { label: 'Gmail / Google Workspace', host: 'smtp.gmail.com', port: 587, hint: 'Use an App Password (Google Account → Security → App passwords).' },
  { label: 'Outlook / Microsoft 365', host: 'smtp.office365.com', port: 587, hint: 'SMTP AUTH must be enabled for the mailbox.' },
  { label: 'Zoho Mail', host: 'smtp.zoho.in', port: 587, hint: 'Use smtp.zoho.com outside India.' },
  { label: 'Amazon SES', host: 'email-smtp.ap-south-1.amazonaws.com', port: 587, hint: 'Use SES SMTP credentials and a verified sender.' },
];

const SmtpSettings = () => {
  const { authFetch } = useAuth();
  const [f, setF] = useState({ smtpEnabled: false, smtpHost: '', smtpPort: 587, smtpUser: '', smtpPassword: '', smtpFrom: '', smtpFromName: '', hasPassword: false });
  const [hint, setHint] = useState('');
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);

  const fetchCfg = useCallback(() => authFetch(`${API}/api/settings/smtp`), [authFetch]);
  useEffect(() => {
    let alive = true;
    fetchCfg().then(r => { if (alive && r.ok) setF(p => ({ ...p, ...r.data, smtpPassword: '' })); });
    return () => { alive = false; };
  }, [fetchCfg]);

  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  const save = async () => {
    setBusy(true); setMsg(null);
    const r = await authFetch(`${API}/api/settings/smtp`, { method: 'POST', body: JSON.stringify(f) });
    setBusy(false);
    setMsg({ ok: r.ok, text: r.data?.message });
    if (r.ok) setF(p => ({ ...p, smtpPassword: '', hasPassword: p.hasPassword || !!p.smtpPassword }));
  };
  const test = async () => {
    setBusy(true); setMsg(null);
    const r = await authFetch(`${API}/api/settings/smtp/test`, { method: 'POST' });
    setBusy(false);
    setMsg({ ok: r.ok, text: r.data?.message });
  };

  const off = !f.smtpEnabled;
  return (
    <div className="smtp-container">
      <div className="smtp-section-header">
        <div className="smtp-title-group">
          <div className="smtp-icon-box"><Mail size={24} /></div>
          <div>
            <h2 className="smtp-title">Email / SMTP</h2>
            <p className="smtp-subtitle">Send sequence and campaign emails from your own address.</p>
          </div>
        </div>
      </div>

      <div className="smtp-toggle-card">
        <div>
          <h4 className="smtp-card-title">Send emails from my mail server</h4>
          <p className="smtp-card-subtitle">We check the login works before saving.</p>
        </div>
        <button className={`smtp-toggle-switch ${f.smtpEnabled ? 'active' : ''}`} onClick={() => setF({ ...f, smtpEnabled: !f.smtpEnabled })} aria-label="Toggle email sending" aria-pressed={f.smtpEnabled}>
          <span className="smtp-toggle-thumb" />
        </button>
      </div>

      <div className="smtp-form">
        <div className="smtp-field">
          <label className="smtp-label" htmlFor="smtp-provider">Quick setup</label>
          <select id="smtp-provider" className="smtp-input" disabled={off} defaultValue="" onChange={e => {
            const p = PROVIDERS.find(x => x.label === e.target.value);
            if (p) { setF({ ...f, smtpHost: p.host, smtpPort: p.port }); setHint(p.hint); }
          }}>
            <option value="">Choose your email provider…</option>
            {PROVIDERS.map(p => <option key={p.label}>{p.label}</option>)}
          </select>
          {hint && <p className="smtp-hint">{hint}</p>}
        </div>

        <div className="smtp-grid-3">
          <div className="smtp-col-2">
            <div className="smtp-field">
              <label className="smtp-label" htmlFor="smtp-host">SMTP host</label>
              <input id="smtp-host" className="smtp-input" value={f.smtpHost} onChange={set('smtpHost')} disabled={off} placeholder="smtp.gmail.com" />
            </div>
          </div>
          <div className="smtp-field">
            <label className="smtp-label" htmlFor="smtp-port">Port</label>
            <input id="smtp-port" type="number" className="smtp-input" value={f.smtpPort} onChange={set('smtpPort')} disabled={off} />
          </div>
        </div>

        <div className="smtp-grid-2">
          <div className="smtp-field">
            <label className="smtp-label" htmlFor="smtp-user">Username</label>
            <input id="smtp-user" className="smtp-input" value={f.smtpUser} onChange={set('smtpUser')} disabled={off} autoComplete="off" />
          </div>
          <div className="smtp-field">
            <label className="smtp-label" htmlFor="smtp-pass">Password</label>
            <input id="smtp-pass" type="password" className="smtp-input" value={f.smtpPassword} onChange={set('smtpPassword')} disabled={off}
              autoComplete="new-password" placeholder={f.hasPassword ? '•••••••• (saved)' : ''} />
            {f.hasPassword && <p className="smtp-hint">Leave blank to keep the current password.</p>}
          </div>
        </div>

        <div className="smtp-grid-2">
          <div className="smtp-field">
            <label className="smtp-label" htmlFor="smtp-from">From email</label>
            <input id="smtp-from" type="email" className="smtp-input" value={f.smtpFrom} onChange={set('smtpFrom')} disabled={off} placeholder="sales@yourcompany.com" />
          </div>
          <div className="smtp-field">
            <label className="smtp-label" htmlFor="smtp-name">From name</label>
            <input id="smtp-name" className="smtp-input" value={f.smtpFromName} onChange={set('smtpFromName')} disabled={off} placeholder="Your Company" />
          </div>
        </div>
      </div>

      {msg && <p role="status" style={{ color: msg.ok ? 'var(--app-green)' : 'var(--app-red)' }}>{msg.text}</p>}

      <div className="smtp-footer" style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
        <button className="smtp-save-btn" onClick={test} disabled={busy || off} style={{ background: 'transparent', color: 'inherit', border: '1px solid var(--app-border)' }}>
          <Send size={16} /> Send test email
        </button>
        <button className="smtp-save-btn" onClick={save} disabled={busy}>
          <Save size={16} /> {busy ? 'Checking…' : 'Save'}
        </button>
      </div>
    </div>
  );
};

export default SmtpSettings;
