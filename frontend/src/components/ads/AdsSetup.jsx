import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { Check, Link2 } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { API } from '../engage/utils';

// What still has to be connected before an ad can run. Only the first open step shows its action.
const AdsSetup = ({ setup }) => {
  const { authFetch } = useAuth();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  const connect = async () => {
    setBusy(true); setErr('');
    const r = await authFetch(`${API}/api/meta/auth-url`).catch(() => null);
    if (!r?.ok) { setBusy(false); return setErr(r?.data?.message || 'Could not reach the server.'); }
    sessionStorage.setItem('meta_oauth_state', r.data.state);
    window.location.href = r.data.url;
  };
  const connectBtn = (label) => <button className="eg-btn primary" onClick={connect} disabled={busy}><Link2 size={14} /> {label}</button>;
  const settings = (label) => <Link className="eg-btn primary" to="/app/settings/meta-ads">{label}</Link>;

  const steps = [
    { done: setup.appConfigured, title: 'Meta app added to the server',
      help: <>The server needs <code>META_APP_ID</code>, <code>META_APP_SECRET</code> and <code>META_REDIRECT_URI</code>. Follow <code>meta_integration_guide.md</code> in the project, then restart the server.</> },
    { done: setup.connected, title: 'Facebook account connected',
      help: setup.expired ? 'Your connection expired. Sign in again.' : 'Sign in with the Facebook account that manages your Page and ad account.', action: connectBtn('Connect Facebook') },
    { done: setup.connected && !setup.error && !setup.missingPermissions.length, title: 'Permission to create ads',
      help: setup.error ? `Meta said: ${setup.error}` : `Still needed: ${setup.missingPermissions.join(', ')}. Reconnect and accept every permission.`, action: connectBtn('Reconnect Facebook') },
    { done: !!setup.page, title: setup.page ? `Page: ${setup.page.name}` : 'Facebook Page chosen', help: 'Your ads appear under this Page’s name.', action: settings('Choose Page') },
    { done: !!setup.adAccount?.active, title: setup.adAccount ? `Ad account: ${setup.adAccount.name}` : 'Ad account chosen',
      help: setup.adAccount ? 'Meta has this ad account disabled or it has an unpaid balance. Fix it in Meta Ads Manager.' : 'Meta charges this account’s payment method for your ads.', action: settings('Choose ad account') },
  ];
  const current = steps.findIndex(s => !s.done);

  return (
    <section className="eg-card ads-setup">
      <h2>Get ready to run ads</h2>
      <ol>
        {steps.map((s, i) => (
          <li key={i} className={s.done ? 'done' : i === current ? 'now' : ''}>
            <span className="ads-step-dot">{s.done ? <Check size={14} aria-label="Done" /> : i + 1}</span>
            <div>
              <strong>{s.title}</strong>
              {i === current && <><p>{s.help}</p>{s.action}</>}
            </div>
          </li>
        ))}
      </ol>
      {err && <p role="alert" className="ads-err">{err}</p>}
    </section>
  );
};

export default AdsSetup;
