import React, { useEffect, useRef, useState } from 'react';
import { useAuth } from '../../../context/AuthContext';
import { useToast } from '../../../context/ToastContext';
import { AudienceFilter, SendHistory, VariableChips } from './shared';
import { API, renderSample, useSends } from './campaignUtils';

const SPEEDS = [
  { value: 30, label: 'Careful: 30 a minute', hint: 'Free Gmail / Outlook accounts (about 500 a day).' },
  { value: 120, label: 'Normal: 120 a minute', hint: 'Google Workspace, Zoho, Microsoft 365 business mailboxes.' },
  { value: 0, label: 'As fast as possible', hint: 'Bulk email services: Amazon SES, Brevo, SendGrid, Mailgun.' },
];

const CampaignEmail = ({ campaign, team, onCampaignChange }) => {
  const { authFetch, isAdmin } = useAuth();
  const toast = useToast();
  const saved = campaign.content?.email || {};
  const [subject, setSubject] = useState(saved.subject || '');
  const [body, setBody] = useState(saved.body || '');
  const [filter, setFilter] = useState({ statuses: [], assigned: 'any' });
  const [speed, setSpeed] = useState(120);
  const [count, setCount] = useState(null);
  const [busy, setBusy] = useState('');
  const [sequences, setSequences] = useState([]);
  const [seqId, setSeqId] = useState('');
  const bodyRef = useRef(null);
  const { sends, reload } = useSends(campaign.id, ['email']);
  const dirty = subject !== (saved.subject || '') || body !== (saved.body || '');

  useEffect(() => {
    if (!isAdmin) return;
    authFetch(`${API}/api/sequences`).then(r => { if (r.ok) setSequences((r.data || []).filter(s => s.is_active)); });
  }, [authFetch, isAdmin]);

  const saveDraft = async () => {
    setBusy('save');
    const r = await authFetch(`${API}/api/campaigns/${campaign.id}`, { method: 'PATCH', body: JSON.stringify({ content: { email: { subject, body } } }) });
    setBusy('');
    if (r.ok) { onCampaignChange(r.data); toast.success('Email saved'); } else toast.error(r.data?.message || 'Could not save');
  };

  const sendTest = async () => {
    setBusy('test');
    const r = await authFetch(`${API}/api/campaigns/${campaign.id}/test-email`, { method: 'POST', body: JSON.stringify({ subject, body }) });
    setBusy('');
    if (r.ok) toast.success(r.data.message); else toast.error(r.data?.message || 'Test failed');
  };

  const send = async () => {
    if (!window.confirm(`Send "${subject}" to ${count?.toLocaleString() ?? 'all matching'} lead${count === 1 ? '' : 's'} now?`)) return;
    setBusy('send');
    const r = await authFetch(`${API}/api/campaigns/${campaign.id}/sends`, {
      method: 'POST', body: JSON.stringify({ channel: 'email', subject, content: body, filter, perMinute: speed }),
    });
    setBusy('');
    if (r.ok) { toast.success('Sending started. You can leave this page; it keeps going.'); reload(); onCampaignChange({ ...campaign, content: { ...campaign.content, email: { subject, body } } }); }
    else toast.error(r.data?.message || 'Could not start the send');
  };

  const enroll = async () => {
    const seq = sequences.find(s => s.id === seqId);
    if (!seq) return;
    const lr = await authFetch(`${API}/api/leads?campaignId=${campaign.id}`);
    const leadIds = lr.ok ? lr.data.map(l => l._id) : [];
    if (!leadIds.length) { toast.error('This campaign has no leads yet.'); return; }
    if (!window.confirm(`Add ${leadIds.length} lead${leadIds.length === 1 ? '' : 's'} to the "${seq.name}" sequence?`)) return;
    setBusy('seq');
    const r = await authFetch(`${API}/api/sequences/${seq.id}/enroll`, { method: 'POST', body: JSON.stringify({ leadIds }) });
    setBusy('');
    if (r.ok) toast.success(r.data.message); else toast.error(r.data?.message || 'Could not add leads');
  };

  const running = sends.some(s => ['queued', 'running'].includes(s.status));
  const speedHint = SPEEDS.find(s => s.value === speed)?.hint;

  if (!isAdmin) {
    return (
      <div className="cw-pane">
        <div className="cw-card"><h3 className="cw-card-title">Campaign emails</h3><p className="cw-card-sub">Your manager sends campaign emails. Here's what went out.</p></div>
        <div className="cw-card"><SendHistory sends={sends} reload={reload} isAdmin={false} /></div>
      </div>
    );
  }

  return (
    <div className="cw-pane">
      <div className="cw-grid-2">
        <div className="cw-card">
          <div className="cw-card-head">
            <div>
              <h3 className="cw-card-title">Write the email</h3>
              <p className="cw-card-sub">Saved with the campaign. Every email gets an unsubscribe link and open/click tracking automatically.</p>
            </div>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <label className="cw-field"><span>Subject</span>
              <input className="cw-input" value={subject} onChange={e => setSubject(e.target.value)} placeholder="e.g. {{first_name}}, your site visit slot is open" maxLength={250} />
            </label>
            <label className="cw-field"><span>Message</span>
              <textarea ref={bodyRef} className="cw-textarea" rows={10} value={body} onChange={e => setBody(e.target.value)}
                placeholder={'Hi {{first_name}},\n\nThanks for your interest in…'} />
            </label>
            <VariableChips targetRef={bodyRef} value={body} onChange={setBody} />
            <div className="cw-row">
              <button className="cw-btn" onClick={saveDraft} disabled={!dirty || busy === 'save'}>{busy === 'save' ? 'Saving…' : dirty ? 'Save' : 'Saved'}</button>
              <button className="cw-btn" onClick={sendTest} disabled={!subject.trim() || !body.trim() || busy === 'test'}>{busy === 'test' ? 'Sending…' : 'Send me a test'}</button>
            </div>
          </div>
        </div>

        <div className="cw-card">
          <h3 className="cw-card-title" style={{ marginBottom: 12 }}>Preview</h3>
          {subject || body ? (
            <div className="cw-preview">
              <div className="cw-preview-subject">{renderSample(subject) || '(no subject)'}</div>
              {renderSample(body)}
              <div className="cw-hint" style={{ marginTop: 18 }}>Your Company · Unsubscribe</div>
            </div>
          ) : <div className="cw-empty">Start writing to see the preview.</div>}
        </div>
      </div>

      <div className="cw-card">
        <div className="cw-card-head">
          <div>
            <h3 className="cw-card-title">Send to campaign leads</h3>
            <p className="cw-card-sub">Runs in the background with a live progress bar. Unsubscribed leads are skipped, and nobody gets the same send twice, even if you resume it.</p>
          </div>
        </div>
        <div className="cw-form-grid">
          <div className="cw-span">
            <AudienceFilter campaignId={campaign.id} channel="email" filter={filter} setFilter={setFilter} team={team} onCount={setCount} />
          </div>
          <label className="cw-field"><span>Sending speed</span>
            <select className="cw-select" value={speed} onChange={e => setSpeed(Number(e.target.value))}>
              {SPEEDS.map(s => <option key={s.value} value={s.value}>{s.label}</option>)}
            </select>
            <span className="cw-hint">{speedHint} Your email provider's daily limit still applies; if it starts refusing, the send stops by itself and can be resumed tomorrow.</span>
          </label>
          <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'flex-end' }}>
            <button className="cw-btn cw-btn-primary cw-btn-lg" onClick={send}
              disabled={!subject.trim() || !body.trim() || !count || busy === 'send' || running}>
              {running ? 'A send is running…' : busy === 'send' ? 'Starting…' : `Send to ${count?.toLocaleString() ?? '…'} lead${count === 1 ? '' : 's'}`}
            </button>
          </div>
        </div>
      </div>

      <div className="cw-card">
        <h3 className="cw-card-title" style={{ marginBottom: 12 }}>Sent from this campaign</h3>
        <SendHistory sends={sends} reload={reload} isAdmin />
      </div>

      {sequences.length > 0 && (
        <div className="cw-card">
          <div className="cw-card-head">
            <div>
              <h3 className="cw-card-title">Automatic follow-ups</h3>
              <p className="cw-card-sub">Put every lead in this campaign into one of your sequences (a series of emails/WhatsApp messages over days). Edit sequences in Marketing → Sequences.</p>
            </div>
          </div>
          <div className="cw-row">
            <select className="cw-select" style={{ maxWidth: 320 }} value={seqId} onChange={e => setSeqId(e.target.value)}>
              <option value="">Choose a sequence…</option>
              {sequences.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
            <button className="cw-btn" onClick={enroll} disabled={!seqId || busy === 'seq'}>{busy === 'seq' ? 'Adding…' : 'Add campaign leads'}</button>
          </div>
        </div>
      )}
    </div>
  );
};

export default CampaignEmail;
