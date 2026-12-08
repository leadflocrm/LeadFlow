import React, { useState, useEffect } from 'react';
import { Smartphone, Bell, Phone, X } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { API } from './utils';
import { onInstallAvailable, promptInstall, isStandalone, isIOS, enablePush, currentPushSubscription, pushSupported } from '../../utils/pwa';
import './engage.css';

const DISMISS_KEY = 'lf_mobile_setup_dismissed';
const readDismissed = () => { try { return localStorage.getItem(DISMISS_KEY) === '1'; } catch { return false; } };

// One-time checklist on My Day: install the app, turn on phone alerts, add your phone number.
const MobileSetup = () => {
  const { authFetch } = useAuth();
  const [dismissed, setDismissed] = useState(readDismissed);
  const [canInstall, setCanInstall] = useState(false);
  const [installed] = useState(() => isStandalone());
  const [pushOn, setPushOn] = useState(null);
  const [phone, setPhone] = useState(null);
  const [phoneInput, setPhoneInput] = useState('');
  const [msg, setMsg] = useState('');

  useEffect(() => onInstallAvailable(setCanInstall), []);
  useEffect(() => {
    let alive = true;
    currentPushSubscription().then(s => { if (alive) setPushOn(!!s); }).catch(() => { if (alive) setPushOn(false); });
    authFetch(`${API}/api/me`).then(r => { if (alive && r.ok) setPhone(r.data.phone || ''); });
    return () => { alive = false; };
  }, [authFetch]);

  const dismiss = () => { try { localStorage.setItem(DISMISS_KEY, '1'); } catch { /* ignore */ } setDismissed(true); };
  const turnOnPush = async () => { const r = await enablePush(authFetch, API); setMsg(r.message || ''); if (r.ok) setPushOn(true); };
  const savePhone = async () => {
    const r = await authFetch(`${API}/api/me`, { method: 'PATCH', body: JSON.stringify({ phone: phoneInput }) });
    setMsg(r.data?.message || ''); if (r.ok) setPhone(phoneInput);
  };

  const steps = [
    !installed && (canInstall || isIOS()) && {
      key: 'install', icon: Smartphone, title: 'Put LeadFlow on your phone',
      body: isIOS() ? 'In Safari tap Share → “Add to Home Screen”.' : 'Opens like an app, one tap from your home screen.',
      action: canInstall ? <button className="eg-btn primary" onClick={() => promptInstall()}>Install</button> : null,
    },
    pushOn === false && pushSupported() && {
      key: 'push', icon: Bell, title: 'Get alerted the moment a lead needs you',
      body: 'New leads, missed response times and due tasks — even when the app is closed.',
      action: <button className="eg-btn primary" onClick={turnOnPush}>Turn on alerts</button>,
    },
    phone === '' && {
      key: 'phone', icon: Phone, title: 'Add your mobile number',
      body: 'Needed to call leads through the company number.',
      action: (
        <span className="eg-keyrow">
          <input className="eg-input" type="tel" placeholder="+91 98765 43210" value={phoneInput} onChange={e => setPhoneInput(e.target.value)} aria-label="Your mobile number" style={{ width: 170 }} />
          <button className="eg-btn primary" onClick={savePhone} disabled={phoneInput.replace(/\D/g, '').length < 8}>Save</button>
        </span>
      ),
    },
  ].filter(Boolean);

  if (dismissed || steps.length === 0) return null;
  return (
    <section className="eg-card" style={{ marginBottom: 20, borderColor: 'var(--app-accent)' }} aria-label="Set up your phone">
      <h2 style={{ justifyContent: 'space-between' }}>
        <span>Set up in 1 minute</span>
        <button className="eg-btn ghost" onClick={dismiss} aria-label="Dismiss"><X size={14} /></button>
      </h2>
      {steps.map(s => (
        <div key={s.key} className="eg-task" style={{ alignItems: 'center' }}>
          <s.icon size={18} color="var(--app-accent)" />
          <div className="eg-task-body"><div className="eg-task-title">{s.title}</div><div className="eg-task-meta">{s.body}</div></div>
          {s.action}
        </div>
      ))}
      {msg && <p role="status" className="eg-task-meta">{msg}</p>}
    </section>
  );
};

export default MobileSetup;
