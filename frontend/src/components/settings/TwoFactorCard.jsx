import React, { useState, useEffect } from 'react';
import { KeyRound, ShieldCheck } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { mfaState, startEnrollment, confirmEnrollment, disableTwoFactor } from '../../utils/mfa';
import '../engage/engage.css';

// Personal 2FA setup (authenticator app). Shown on Privacy & Security.
const TwoFactorCard = () => {
  const { refreshMfa } = useAuth();
  const [enabled, setEnabled] = useState(null);   // null = loading
  const [setup, setSetup] = useState(null);       // { factorId, qr, secret }
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);

  useEffect(() => {
    let alive = true;
    mfaState().then(s => { if (alive) setEnabled(s.enabled); }).catch(() => { if (alive) setEnabled('unknown'); });
    return () => { alive = false; };
  }, []);

  const run = async (fn) => { setBusy(true); setMsg(null); try { await fn(); } catch (e) { setMsg({ ok: false, text: e.message }); } finally { setBusy(false); } };

  const begin = () => run(async () => setSetup(await startEnrollment()));
  const confirm = () => run(async () => {
    await confirmEnrollment(setup.factorId, code);
    setSetup(null); setCode(''); setEnabled(true); await refreshMfa();
    setMsg({ ok: true, text: 'Two-factor sign-in is on. You will be asked for a code each time you sign in.' });
  });
  const turnOff = () => {
    if (!window.confirm('Turn off two-factor sign-in? Your account will be protected by your password only.')) return;
    run(async () => { await disableTwoFactor(); setEnabled(false); setMsg({ ok: true, text: 'Two-factor sign-in is off.' }); });
  };

  return (
    <section className="eg-card" style={{ marginBottom: 20 }}>
      <h2><KeyRound size={16} /> Two-factor sign-in</h2>
      <p className="eg-task-meta" style={{ marginTop: -4 }}>
        Protect your account with a code from an authenticator app (Google Authenticator, Microsoft Authenticator, Authy) in addition to your password.
        Strongly recommended for the manager.
      </p>

      {enabled === 'unknown' ? <p role="alert">Two-factor status unavailable. Reload to retry.</p> : enabled === null ? <span className="skel skel-line" style={{ width: 200 }} /> : enabled && !setup ? (
        <div className="eg-keyrow">
          <span style={{ flex: 1 }}><ShieldCheck size={16} color="var(--app-green)" /> <strong>On</strong> for your account</span>
          <button className="eg-btn" onClick={turnOff} disabled={busy}>Turn off</button>
        </div>
      ) : !setup ? (
        <button className="eg-btn primary" onClick={begin} disabled={busy}>{busy ? 'Starting…' : 'Set up two-factor sign-in'}</button>
      ) : (
        <div className="eg-form" style={{ maxWidth: 420 }}>
          <ol style={{ margin: 0, paddingLeft: 18, display: 'grid', gap: 6 }}>
            <li>Open your authenticator app and scan this code:</li>
          </ol>
          <img src={setup.qr} alt="QR code for your authenticator app" width={180} height={180} style={{ background: '#fff', borderRadius: 8, border: '1px solid var(--app-border)' }} />
          <p className="eg-task-meta" style={{ margin: 0 }}>Can’t scan? Enter this key manually: <code style={{ userSelect: 'all' }}>{setup.secret}</code></p>
          <label className="eg-label">2. Enter the 6-digit code it shows
            <input className="eg-input" value={code} onChange={e => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
              inputMode="numeric" autoComplete="one-time-code" maxLength={6} placeholder="123456" style={{ letterSpacing: '0.3em', maxWidth: 180 }} autoFocus />
          </label>
          <div className="eg-actions">
            <button className="eg-btn" onClick={() => { setSetup(null); setCode(''); }} disabled={busy}>Cancel</button>
            <button className="eg-btn primary" onClick={confirm} disabled={busy || code.length !== 6}>{busy ? 'Checking…' : 'Turn on'}</button>
          </div>
        </div>
      )}
      {msg && <p role="status" style={{ color: msg.ok ? 'var(--app-green)' : 'var(--app-red)', marginBottom: 0 }}>{msg.text}</p>}
    </section>
  );
};

export default TwoFactorCard;
