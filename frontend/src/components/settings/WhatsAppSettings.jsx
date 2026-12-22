import React, { useState, useEffect, useCallback } from 'react';
import { useAuth } from '../../context/AuthContext';
import { Smartphone, Book, Save, RefreshCw, Copy, Unplug } from 'lucide-react';
import ConfirmDialog from '../ui/ConfirmDialog';
import './WhatsAppSettings.css';

const API = import.meta.env.VITE_API_URL || 'http://localhost:5050';

const WhatsAppSettings = () => {
  const { authFetch } = useAuth();
  const [cfg, setCfg] = useState({
    whatsappEnabled: false, connected: false, hasToken: false,
    whatsappApiKey: '', phoneNumberId: '', bizAccountId: '', verifyToken: '',
  });
  const [msg, setMsg] = useState(null); // { ok, text }
  const [busy, setBusy] = useState(false);
  const [templates, setTemplates] = useState([]);
  const [confirmDisconnect, setConfirmDisconnect] = useState(false);

  const load = useCallback(async () => {
    const r = await authFetch(`${API}/api/settings/whatsapp`);
    if (r.ok) setCfg(p => ({ ...p, ...(r.data || {}), whatsappApiKey: '' }));
    const t = await authFetch(`${API}/api/whatsapp/templates`);
    if (t.ok) setTemplates(t.data || []);
  }, [authFetch]);

  useEffect(() => { load(); }, [load]);

  const save = async () => {
    setBusy(true); setMsg(null);
    try {
      // Filling in the connection details and saving turns the service on.
      const filled = !!(cfg.phoneNumberId?.trim() && (cfg.whatsappApiKey || cfg.hasToken));
      const body = { ...cfg, whatsappEnabled: cfg.whatsappEnabled || filled };
      const r = await authFetch(`${API}/api/settings/whatsapp`, { method: 'POST', body: JSON.stringify(body) });
      if (r.ok) {
        const who = r.data.number ? ` Connected number: ${r.data.number}${r.data.verifiedName ? ` (${r.data.verifiedName})` : ''}.` : '';
        setMsg({ ok: true, text: `Saved.${who}` });
        load();
      } else setMsg({ ok: false, text: r.data?.message || 'Could not save.' });
    } finally { setBusy(false); }
  };

  const syncTemplates = async () => {
    setBusy(true); setMsg(null);
    try {
      const r = await authFetch(`${API}/api/whatsapp/templates/sync`, { method: 'POST' });
      setMsg(r.ok ? { ok: true, text: `Synced ${r.data.synced} templates.` } : { ok: false, text: r.data?.message || 'Sync failed.' });
      if (r.ok) load();
    } finally { setBusy(false); }
  };

  const disconnect = async () => {
    setConfirmDisconnect(false);
    setBusy(true); setMsg(null);
    try {
      const r = await authFetch(`${API}/api/whatsapp/disconnect`, { method: 'POST' });
      setMsg({ ok: r.ok, text: r.data?.message || (r.ok ? 'Disconnected.' : 'Could not disconnect.') });
      if (r.ok) {
        setCfg(p => ({ ...p, whatsappEnabled: false, connected: false, hasToken: false, whatsappApiKey: '', phoneNumberId: '', bizAccountId: '' }));
        setTemplates([]);
      }
    } finally { setBusy(false); }
  };

  const webhookUrl = `${API}/webhook/whatsapp`;
  const copy = (v) => navigator.clipboard?.writeText(v);

  return (
    <div className="whatsapp-container">
      <div className="whatsapp-section-header">
        <div className="whatsapp-title-group">
          <div className="whatsapp-icon-box"><Smartphone size={24} /></div>
          <div>
            <h2 className="whatsapp-title">WhatsApp</h2>
            <p className="whatsapp-subtitle">Connect your WhatsApp Business Cloud API number.</p>
          </div>
        </div>
        <div className={`whatsapp-status-badge ${cfg.connected ? 'connected' : 'disconnected'}`}>
          <div className={`whatsapp-pulse ${cfg.connected ? 'animate-pulse' : ''}`} />
          {cfg.connected ? 'Connected' : 'Disconnected'}
        </div>
      </div>

      <p className="whatsapp-hint" style={{ margin: 0 }}>
        Optional. Without the API you can still message leads from your own WhatsApp: open a campaign → WhatsApp tab → “Send from your WhatsApp”.
      </p>

      <div className="whatsapp-toggle-card">
        <div>
          <h4 className="whatsapp-card-title">Enable WhatsApp Service</h4>
          <p className="whatsapp-card-subtitle">Lets the team message leads and receive replies in Chat.</p>
        </div>
        <button className={`whatsapp-toggle-switch ${cfg.whatsappEnabled ? 'active' : ''}`}
          onClick={() => setCfg({ ...cfg, whatsappEnabled: !cfg.whatsappEnabled })} aria-label="Toggle WhatsApp" role="switch" aria-checked={cfg.whatsappEnabled}>
          <span className="whatsapp-toggle-thumb" />
        </button>
      </div>

      <div className="whatsapp-form">
        <div className="whatsapp-field">
          <label className="whatsapp-label">Permanent Access Token</label>
          <input type="password" className="whatsapp-input" autoComplete="new-password"
            placeholder={cfg.hasToken ? '•••••••• (saved — enter a new one to replace)' : 'EAAG…'}
            value={cfg.whatsappApiKey} onChange={e => setCfg({ ...cfg, whatsappApiKey: e.target.value })} />
          <p className="whatsapp-hint">Create a System User in Meta Business Settings and generate a token with whatsapp_business_messaging and whatsapp_business_management.</p>
        </div>

        <div className="whatsapp-grid-2">
          <div className="whatsapp-field">
            <label className="whatsapp-label">Phone Number ID</label>
            <input type="text" className="whatsapp-input" placeholder="123456789012345"
              value={cfg.phoneNumberId || ''} onChange={e => setCfg({ ...cfg, phoneNumberId: e.target.value })} />
          </div>
          <div className="whatsapp-field">
            <label className="whatsapp-label">WhatsApp Business Account ID</label>
            <input type="text" className="whatsapp-input" placeholder="987654321098765"
              value={cfg.bizAccountId || ''} onChange={e => setCfg({ ...cfg, bizAccountId: e.target.value })} />
          </div>
        </div>

        {cfg.verifyToken && (
          <div className="whatsapp-field">
            <label className="whatsapp-label">Webhook (paste into Meta → WhatsApp → Configuration)</label>
            <div style={{ display: 'grid', gap: 6 }}>
              <button type="button" className="whatsapp-input" style={{ textAlign: 'left', cursor: 'pointer' }} onClick={() => copy(webhookUrl)}>
                <Copy size={12} /> Callback URL: {webhookUrl}
              </button>
              <button type="button" className="whatsapp-input" style={{ textAlign: 'left', cursor: 'pointer' }} onClick={() => copy(cfg.verifyToken)}>
                <Copy size={12} /> Verify token: {cfg.verifyToken}
              </button>
            </div>
            <p className="whatsapp-hint">Subscribe to the “messages” field so replies and delivery receipts show up in Chat.</p>
          </div>
        )}

        <div className="whatsapp-field">
          <label className="whatsapp-label">Approved message templates ({templates.length})</label>
          <p className="whatsapp-hint">Templates are required to start a conversation or run a broadcast. Create them in Meta, then sync.</p>
          <button type="button" className="whatsapp-guide-btn" onClick={syncTemplates} disabled={busy || !cfg.connected}>
            <RefreshCw size={14} /> Sync templates
          </button>
        </div>
      </div>

      {msg && <p role="status" style={{ color: msg.ok ? '#4ade80' : '#f87171', margin: '8px 0' }}>{msg.text}</p>}

      <div className="whatsapp-guide-card">
        <div className="whatsapp-guide-left">
          <div className="whatsapp-guide-icon"><Book size={20} /></div>
          <div>
            <h4 className="whatsapp-guide-title">Setup checklist</h4>
            <p className="whatsapp-guide-subtitle">1) Add a number in WhatsApp Manager. 2) Create a System User token. 3) Paste IDs above and Save. 4) Add the webhook. 5) Sync templates.</p>
          </div>
        </div>
      </div>

      <div className="whatsapp-footer">
        {(cfg.hasToken || cfg.phoneNumberId) && (
          <button className="whatsapp-disconnect-btn" onClick={() => setConfirmDisconnect(true)} disabled={busy}>
            <Unplug size={16} /> Disconnect
          </button>
        )}
        <button className="whatsapp-save-btn" onClick={save} disabled={busy}>
          <Save size={16} /> {busy ? 'Working…' : 'Save Changes'}
        </button>
      </div>
      <ConfirmDialog open={confirmDisconnect} danger title="Disconnect WhatsApp?" confirmLabel="Disconnect"
        message="The access token, Phone Number ID, Business Account ID and synced templates will be deleted. Conversations already received stay in Chat."
        onConfirm={disconnect} onCancel={() => setConfirmDisconnect(false)} />
    </div>
  );
};

export default WhatsAppSettings;
