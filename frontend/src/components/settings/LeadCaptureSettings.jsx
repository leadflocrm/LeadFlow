import React, { useState, useEffect, useCallback } from 'react';
import { Timer, Code2, Globe, Copy, RotateCcw, Check } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { API } from '../engage/utils';
import '../engage/engage.css';
import PageSkeleton from '../ui/PageSkeleton';

const CopyBtn = ({ text }) => {
  const [done, setDone] = useState(false);
  return (
    <button type="button" className="eg-btn" onClick={() => { navigator.clipboard?.writeText(text); setDone(true); setTimeout(() => setDone(false), 1500); }}>
      {done ? <Check size={12} /> : <Copy size={12} />} {done ? 'Copied' : 'Copy'}
    </button>
  );
};

const PRESETS = [5, 15, 30, 60];

const LeadCaptureSettings = () => {
  const { authFetch } = useAuth();
  const [cfg, setCfg] = useState(null);
  const [sla, setSla] = useState({ enabled: true, minutes: 15, escalateMinutes: 30 });
  const [msg, setMsg] = useState(null);
  const [tab, setTab] = useState('form');

  const [consentText, setConsentText] = useState('I agree to be contacted about my enquiry.');
  const fetchCfg = useCallback(() => Promise.all([authFetch(`${API}/api/settings/capture`), authFetch(`${API}/api/settings/privacy`)]), [authFetch]);
  const apply = useCallback(([r, p]) => {
    if (r.ok) { setCfg(r.data); setSla(r.data.sla); }
    if (p?.ok && p.data.consentText) setConsentText(p.data.consentText);
  }, []);
  const load = () => fetchCfg().then(apply);

  useEffect(() => {
    let alive = true;
    fetchCfg().then(r => { if (alive) apply(r); });
    return () => { alive = false; };
  }, [fetchCfg, apply]);

  const saveSla = async () => {
    setMsg(null);
    const r = await authFetch(`${API}/api/settings/sla`, { method: 'PATCH', body: JSON.stringify({ ...sla, minutes: Number(sla.minutes), escalateMinutes: Number(sla.escalateMinutes) }) });
    setMsg({ ok: r.ok, text: r.data?.message });
  };

  const rotate = async (which) => {
    if (!window.confirm('Generate a new key? Forms and integrations using the old key will stop working until you update them.')) return;
    await authFetch(`${API}/api/settings/capture/rotate`, { method: 'POST', body: JSON.stringify({ which }) });
    load();
  };

  if (!cfg) return <PageSkeleton variant="form" />;

  const endpoint = `${API}/api/capture/${cfg.captureKey}`;
  const htmlForm = `<form action="${endpoint}" method="POST">
  <input name="name" placeholder="Your name" required>
  <input name="phone" type="tel" placeholder="Phone number">
  <input name="email" type="email" placeholder="Email">
  <textarea name="message" placeholder="How can we help?"></textarea>
  <label><input type="checkbox" name="consent" value="yes" required> ${consentText.replace(/[<>]/g, '')}</label>
  <input type="hidden" name="consent_text" value="${consentText.replace(/["<>]/g, '')}">
  <!-- spam trap: keep hidden -->
  <input name="_hp" style="display:none" tabindex="-1" autocomplete="off">
  <!-- optional: where to send people after submitting -->
  <input type="hidden" name="redirect" value="https://your-site.com/thank-you">
  <button type="submit">Get a call back</button>
</form>
<script>
  // Pass ad tracking (utm_*, gclid, fbclid) from the page URL into the form
  (function () {
    var f = document.currentScript.previousElementSibling, p = new URLSearchParams(location.search);
    ['utm_source','utm_medium','utm_campaign','utm_term','utm_content','utm_id','gclid','fbclid'].forEach(function (k) {
      if (p.get(k)) { var i = document.createElement('input'); i.type = 'hidden'; i.name = k; i.value = p.get(k); f.appendChild(i); }
    });
    var u = document.createElement('input'); u.type = 'hidden'; u.name = 'page_url'; u.value = location.href; f.appendChild(u);
  })();
</script>`;
  const curl = `curl -X POST ${endpoint} \\
  -H "Content-Type: application/json" \\
  -d '{"name":"Asha Rao","phone":"+919876543210","email":"asha@example.com","source":"Partner site","message":"Wants a demo"}'`;

  return (
    <div className="eg-page" style={{ padding: 0 }}>
      <div className="eg-head">
        <div>
          <h1>Lead capture &amp; response time</h1>
          <p>Bring leads in from anywhere, and make sure every one gets a fast reply.</p>
        </div>
      </div>

      {/* Response time */}
      <section className="eg-card" style={{ marginBottom: 20 }}>
        <h2><Timer size={16} /> Response time rule</h2>
        <p style={{ color: 'var(--app-muted)', marginTop: -4 }}>
          Leads contacted within minutes are far more likely to convert. If nobody responds in time, the assigned employee is alerted,
          and if it is still waiting, the manager is told.
        </p>
        <div className="eg-form">
          <label style={{ display: 'flex', gap: 8, alignItems: 'center', cursor: 'pointer' }}>
            <input type="checkbox" checked={sla.enabled} onChange={e => setSla({ ...sla, enabled: e.target.checked })} />
            Track response time for new leads
          </label>
          <div className="eg-label">Respond to every new lead within
            <div className="eg-chips">
              {PRESETS.map(m => (
                <button key={m} type="button" className={`eg-chip ${Number(sla.minutes) === m ? 'on' : ''}`} onClick={() => setSla({ ...sla, minutes: m })} disabled={!sla.enabled}>
                  {m < 60 ? `${m} min` : '1 hour'}
                </button>
              ))}
              <input type="number" min={1} max={1440} className="eg-input" style={{ width: 110 }} value={sla.minutes}
                onChange={e => setSla({ ...sla, minutes: e.target.value })} disabled={!sla.enabled} aria-label="Custom minutes" />
            </div>
          </div>
          <label className="eg-label">Alert the manager if still waiting after another
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <input type="number" min={1} max={2880} className="eg-input" style={{ width: 110 }} value={sla.escalateMinutes}
                onChange={e => setSla({ ...sla, escalateMinutes: e.target.value })} disabled={!sla.enabled} />
              <span>minutes</span>
            </div>
          </label>
          <div><button className="eg-btn primary" onClick={saveSla}>Save rule</button></div>
          {msg && <p role="status" style={{ color: msg.ok ? 'var(--app-green)' : 'var(--app-red)', margin: 0 }}>{msg.text}</p>}
        </div>
      </section>

      {/* Sources */}
      <section className="eg-card">
        <h2><Globe size={16} /> Lead sources</h2>
        <div className="eg-chips" style={{ marginBottom: 14 }} role="tablist">
          {[['form', 'Website form'], ['api', 'API'], ['google', 'Google Ads']].map(([id, label]) => (
            <button key={id} role="tab" aria-selected={tab === id} className={`eg-chip ${tab === id ? 'on' : ''}`} onClick={() => setTab(id)}>{label}</button>
          ))}
        </div>

        {tab === 'form' && (
          <>
            <p>Paste this into any page of your website (WordPress, Wix, Webflow, plain HTML). Submissions appear as leads instantly, with the ad campaign they came from.</p>
            <div className="eg-code"><CopyBtn text={htmlForm} />{htmlForm}</div>
          </>
        )}

        {tab === 'api' && (
          <>
            <p>Send leads from any tool (Zapier, Make, your own backend). Fields: <code>name, phone, email, company, message, source</code> and any <code>utm_*</code>. Duplicates are merged automatically by phone or email.</p>
            <div className="eg-code"><CopyBtn text={curl} />{curl}</div>
          </>
        )}

        {tab === 'google' && (
          <div className="eg-form">
            <p style={{ margin: 0 }}>In Google Ads, open your lead form asset → <em>Lead delivery</em> → <em>Webhook integration</em>, and paste:</p>
            <div className="eg-label">Webhook URL
              <div className="eg-keyrow"><code>{`${API}/webhook/google-leads`}</code><CopyBtn text={`${API}/webhook/google-leads`} /></div>
            </div>
            <div className="eg-label">Key
              <div className="eg-keyrow"><code>{cfg.googleKey}</code><CopyBtn text={cfg.googleKey} />
                <button className="eg-btn" onClick={() => rotate('google')} title="Generate new key"><RotateCcw size={12} /></button></div>
            </div>
            <p style={{ color: 'var(--app-muted)', margin: 0 }}>Click “Send test data” in Google Ads; a lead marked “Google Ads (test)” should appear.</p>
          </div>
        )}

        <div className="eg-label" style={{ marginTop: 16 }}><span><Code2 size={12} /> Your form key (safe to embed — it can only create leads)</span>
          <div className="eg-keyrow"><code>{cfg.captureKey}</code><CopyBtn text={cfg.captureKey} />
            <button className="eg-btn" onClick={() => rotate('capture')} title="Generate new key"><RotateCcw size={12} /></button></div>
        </div>
      </section>
    </div>
  );
};

export default LeadCaptureSettings;
