import React, { useEffect, useRef, useState } from 'react';
import { AlertTriangle, X } from 'lucide-react';
import { useAuth } from '../../../context/AuthContext';
import { useToast } from '../../../context/ToastContext';
import { AudienceFilter, SendHistory, VariableChips } from './shared';
import { ACTIVE, API, renderSample, useSends } from './campaignUtils';
import ManualChannel from './ManualChannel';

const VAR_DEFAULT = (v, i) => (v.key === 'body:1' || (i === 0 && v.key.startsWith('body:')) ? '{{first_name}}' : v.example || '');

// Fill a template's {{1}}, {{2}}… with what the person typed, for the sample preview.
const previewTemplate = (plan, values) => {
  const sub = (text, part) => String(text || '').replace(/\{\{\s*(\w+)\s*\}\}/g, (m, k) => renderSample(values[`${part}:${k}`] || '') || m);
  return [plan.headerText && sub(plan.headerText, 'header'), sub(plan.body, 'body')].filter(Boolean).join('\n\n');
};

const ErrorNote = ({ children, onClose }) => (
  <div className="cw-note error" role="alert">
    <AlertTriangle size={16} />
    <span>{children}</span>
    {onClose && <button className="cw-note-close" onClick={onClose} aria-label="Dismiss"><X size={14} /></button>}
  </div>
);

// Business API broadcast: only when the company connected a WhatsApp Business Account.
const ApiBroadcast = ({ campaign, team }) => {
  const { authFetch } = useAuth();
  const toast = useToast();
  const [templates, setTemplates] = useState(null);
  const [templateName, setTemplateName] = useState(campaign.content?.whatsapp?.templateName || '');
  const [plan, setPlan] = useState(null); // what the chosen template needs, from Meta
  const [planBusy, setPlanBusy] = useState(false);
  const [values, setValues] = useState({});
  const [kind, setKind] = useState('template'); // 'template' | 'text'
  const [text, setText] = useState(campaign.content?.whatsapp?.text || '');
  const [filter, setFilter] = useState({ statuses: [], assigned: 'any' });
  const [count, setCount] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const textRef = useRef(null);
  const { sends, reload } = useSends(campaign.id, ['whatsapp_api']);
  const tpl = templates?.find(t => t.name === templateName);

  useEffect(() => {
    authFetch(`${API}/api/whatsapp/templates`).then(r => setTemplates(r.ok ? r.data || [] : []));
  }, [authFetch]);

  // Ask Meta what the chosen template needs (header, variables, buttons) and whether it can be broadcast.
  useEffect(() => {
    setPlan(null); setError(null);
    if (!templateName || !templates) return undefined;
    let alive = true;
    setPlanBusy(true);
    authFetch(`${API}/api/whatsapp/templates/inspect`, { method: 'POST', body: JSON.stringify({ name: templateName, language: tpl?.language }) })
      .then(r => {
        if (!alive) return;
        setPlanBusy(false);
        if (!r.ok) { setPlan({ error: r.data?.message || 'Could not check this template with Meta.' }); return; }
        setPlan(r.data);
        if (!r.data.error) setValues(Object.fromEntries(r.data.vars.map((v, i) => [v.key, VAR_DEFAULT(v, i)])));
      });
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [templateName, templates, authFetch]);

  // Tell the person how a send ended, so a failure never goes unnoticed.
  const seen = useRef(null);
  useEffect(() => {
    const prev = seen.current;
    seen.current = Object.fromEntries(sends.map(s => [s.id, s.status]));
    if (!prev) return;
    sends.forEach(s => {
      if (!ACTIVE.includes(prev[s.id]) || ACTIVE.includes(s.status)) return;
      if (s.status === 'done' && !s.failed) toast.success(`WhatsApp sent to ${s.sent} lead${s.sent === 1 ? '' : 's'}.`);
      else if (s.status === 'done') toast.error(`${s.sent} sent, ${s.failed} failed. See "Who failed" below.`);
      else if (s.status === 'failed') toast.error(s.last_error || 'The send stopped.');
    });
    // toast is a new object every render; only a change in sends matters here.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sends]);

  const missing = plan?.vars?.filter(v => !String(values[v.key] || '').trim()) || [];
  const running = sends.some(s => ACTIVE.includes(s.status));
  const canSend = !busy && !running && count > 0 && (kind === 'text' ? !!text.trim() : !!plan && !plan.error && !missing.length);

  const send = async () => {
    setError(null);
    const what = kind === 'text' ? 'this message' : `the "${templateName}" template`;
    if (!window.confirm(`Send ${what} to ${count?.toLocaleString()} lead${count === 1 ? '' : 's'} now? Meta bills each message.`)) return;
    setBusy(true);
    const payload = kind === 'text'
      ? { channel: 'whatsapp_api', content: text.trim(), filter }
      : { channel: 'whatsapp_api', templateName, language: plan.language, variables: values, filter };
    const r = await authFetch(`${API}/api/campaigns/${campaign.id}/sends`, { method: 'POST', body: JSON.stringify(payload) });
    setBusy(false);
    if (r.ok) { toast.success('Sending started. Progress shows below.'); reload(); }
    else { const m = r.data?.message || 'Could not start the send.'; setError(m); toast.error(m); }
  };

  const templateForm = (
    <>
      <label className="cw-field"><span>Approved template</span>
        <select className="cw-select" value={templateName} onChange={e => setTemplateName(e.target.value)} disabled={!templates}>
          <option value="">{templates ? 'Choose…' : 'Loading…'}</option>
          {(templates || []).map(t => (
            <option key={t.id} value={t.name}>
              {t.name} ({t.language}){t.category === 'AUTHENTICATION' ? ' · one-time code, not for campaigns' : ''}
            </option>
          ))}
        </select>
        {templates?.length === 0 && <span className="cw-hint">No approved templates yet. Create one in WhatsApp Manager, then press "Sync templates" in Settings → WhatsApp.</span>}
        {planBusy && <span className="cw-hint">Checking the template with Meta…</span>}
      </label>
      {plan?.error && <div className="cw-span"><ErrorNote>{plan.error}</ErrorNote></div>}
      {plan && !plan.error && (
        <>
          <div className="cw-span" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 16 }}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {plan.vars.length === 0
                ? <span className="cw-hint">This template has nothing to fill in. Every lead gets the same text.</span>
                : plan.vars.map(v => (
                  <label key={v.key} className="cw-field"><span>{v.label}</span>
                    <input className="cw-input" value={values[v.key] || ''} placeholder={v.media ? 'https://…' : v.example || ''}
                      onChange={e => setValues(x => ({ ...x, [v.key]: e.target.value }))} />
                  </label>
                ))}
              {plan.vars.some(v => !v.media) && <span className="cw-hint">You can use {'{{first_name}}'}, {'{{name}}'}, {'{{company}}'} or {'{{my_company}}'} in any field. Each lead gets their own.</span>}
            </div>
            <div className="cw-preview wa">{previewTemplate(plan, values)}</div>
          </div>
        </>
      )}
    </>
  );

  const textForm = (
    <>
      <label className="cw-field cw-span"><span>Message</span>
        <textarea ref={textRef} className="cw-textarea" rows={5} maxLength={4000} value={text} onChange={e => setText(e.target.value)} placeholder="Hi {{first_name}}, …" />
      </label>
      <div className="cw-span"><VariableChips targetRef={textRef} value={text} onChange={setText} /></div>
      {text && <div className="cw-span cw-preview wa">{renderSample(text)}</div>}
      <div className="cw-span cw-note warn">
        <AlertTriangle size={16} />
        <span><strong>Only reaches leads who messaged your business number in the last 24 hours.</strong> WhatsApp rejects it for everyone else, and they show as failed. For new leads, use an approved template.</span>
      </div>
    </>
  );

  return (
    <>
      <div className="cw-card">
        <div className="cw-card-head">
          <div>
            <h3 className="cw-card-title">Send automatically with the WhatsApp Business API</h3>
            <p className="cw-card-sub">One click sends to every lead you pick. The server does the sending, so you can leave this page.</p>
          </div>
        </div>
        <div className="cw-chips" style={{ marginBottom: 14 }}>
          <button className={`cw-chip ${kind === 'template' ? 'on' : ''}`} onClick={() => { setKind('template'); setError(null); }}>Approved template</button>
          <button className={`cw-chip ${kind === 'text' ? 'on' : ''}`} onClick={() => { setKind('text'); setError(null); }}>Plain message (24-hour window)</button>
        </div>
        <div className="cw-form-grid">
          {kind === 'text' ? textForm : templateForm}
          <div className="cw-span"><AudienceFilter campaignId={campaign.id} channel="whatsapp_api" filter={filter} setFilter={setFilter} team={team} onCount={setCount} /></div>
          {error && <div className="cw-span"><ErrorNote onClose={() => setError(null)}>{error}</ErrorNote></div>}
          <div className="cw-span cw-row">
            <button className="cw-btn cw-btn-wa cw-btn-lg" onClick={send} disabled={!canSend}>
              {busy ? 'Starting…' : running ? 'A send is running…' : `Send to ${count?.toLocaleString() ?? '…'} lead${count === 1 ? '' : 's'}`}
            </button>
            {kind === 'template' && missing.length > 0 && plan && !plan.error && <span className="cw-hint">Fill in every field above first.</span>}
          </div>
        </div>
      </div>
      <div className="cw-card">
        <h3 className="cw-card-title" style={{ marginBottom: 12 }}>API sends</h3>
        <SendHistory sends={sends} reload={reload} isAdmin />
      </div>
    </>
  );
};

const CampaignWhatsApp = ({ campaign, team, summary, onCampaignChange }) => {
  const { authFetch, isAdmin } = useAuth();
  const toast = useToast();
  const apiReady = !!summary?.whatsappApi;
  // Automatic API sending is the default once it's connected; the person can still switch to hand-sending.
  const [choice, setMode] = useState(null);
  const mode = choice ?? (apiReady && isAdmin ? 'api' : 'own');

  const downloadContacts = async () => {
    const r = await authFetch(`${API}/api/campaigns/${campaign.id}/contacts.vcf`, { responseType: 'blob' });
    if (!r.ok) { toast.error('Could not export contacts'); return; }
    const url = URL.createObjectURL(await r.blob());
    const a = Object.assign(document.createElement('a'), { href: url, download: `${campaign.name.replace(/[^\w\- ]+/g, '').trim() || 'campaign'}-contacts.vcf` });
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return (
    <div className="cw-pane">
      {isAdmin && apiReady && (
        <div className="cw-chips">
          <button className={`cw-chip ${mode === 'api' ? 'on' : ''}`} onClick={() => setMode('api')}>Send automatically (Business API)</button>
          <button className={`cw-chip ${mode === 'own' ? 'on' : ''}`} onClick={() => setMode('own')}>Send by hand from your WhatsApp</button>
        </div>
      )}

      {mode === 'api' && apiReady && isAdmin
        ? <ApiBroadcast campaign={campaign} team={team} />
        : <ManualChannel campaign={campaign} team={team} channel="whatsapp" onCampaignChange={onCampaignChange} />}

      <div className="cw-card">
        <div className="cw-card-head">
          <div>
            <h3 className="cw-card-title">Broadcast lists in the WhatsApp Business app</h3>
            <p className="cw-card-sub">
              Free and quick for big lists. Download the campaign's contacts, import them into your phone, then in the WhatsApp Business app
              create broadcast lists of up to 256 contacts each and send one message to the whole list.
            </p>
          </div>
          <button className="cw-btn" onClick={downloadContacts} disabled={!summary?.whatsappable}>Download contacts ({summary?.whatsappable ?? 0})</button>
        </div>
        <div className="cw-note warn">
          <AlertTriangle size={16} />
          <span><strong>Only people who saved your number get broadcast-list messages.</strong> Everyone else simply doesn't receive them, and WhatsApp doesn't tell you who. For new leads, use the sending queue above.</span>
        </div>
      </div>
    </div>
  );
};

export default CampaignWhatsApp;
