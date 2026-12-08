import React, { useState, useEffect } from 'react';
import { AIMessageGenerator } from '../ai/AIPanel';
import { useAuth } from '../../context/AuthContext';

const API = import.meta.env.VITE_API_URL || 'http://localhost:5050';
import './CampaignWizard.css';

const CHANNELS = [
  { id: 'WhatsApp', icon: '💬', label: 'WhatsApp', desc: 'Send messages via WhatsApp Business API' },
  { id: 'Email',   icon: '✉️', label: 'Email',    desc: 'Reach leads via email campaigns' },
  { id: 'SMS',     icon: '📱', label: 'SMS',      desc: 'Quick SMS blasts to phone numbers' },
];

const SOURCES = ['Meta Ads', 'WhatsApp', 'Website', 'Google Ads', 'Instagram', 'Manual', 'Organic'];
const STATUSES = ['New', 'Contacted', 'In Progress'];
const SCORE_RANGES = [
  { label: 'Any Score', min: 0, max: 100 },
  { label: 'Hot (70–100)', min: 70, max: 100 },
  { label: 'Warm (40–69)', min: 40, max: 69 },
  { label: 'Cold (0–39)', min: 0, max: 39 },
];

const TEMPLATES = {
  WhatsApp: [
    { id: 'intro', label: 'Introduction', body: 'Hi {{name}} 👋, I\'m reaching out from LeadFlow. We saw you were interested in our services. Can we schedule a quick call?' },
    { id: 'followup', label: 'Follow-up', body: 'Hi {{name}}, just following up on my previous message. We\'d love to help {{company}} grow. Are you available for a 15-min chat?' },
    { id: 'offer', label: 'Special Offer', body: 'Hi {{name}} 🎉, exciting news! We have a limited-time offer for {{company}}. Reply YES to know more!' },
  ],
  Email: [
    { id: 'intro', label: 'Introduction', body: 'Hi {{name}},\n\nThank you for your interest. I\'d love to connect and understand how we can help {{company}}.\n\nLooking forward to hearing from you.\n\nBest regards' },
    { id: 'followup', label: 'Follow-up', body: 'Hi {{name}},\n\nJust wanted to follow up on my earlier email. We help businesses like {{company}} streamline their lead management.\n\nWould you be open to a quick call this week?' },
  ],
  SMS: [
    { id: 'intro', label: 'Introduction', body: 'Hi {{name}}, this is LeadFlow reaching out. Interested in growing your business? Reply YES for more info.' },
    { id: 'followup', label: 'Follow-up', body: 'Hi {{name}}, following up on our earlier message. Would love to connect! Reply CALL for a free consultation.' },
  ],
};

const VARIABLES = ['{{name}}', '{{company}}', '{{source}}'];

const WizardProgress = ({ step }) => {
  const steps = ['Channel', 'Audience', 'Message', 'Schedule'];
  return (
    <div className="wiz-progress">
      {steps.map((label, i) => (
        <div key={label} className="wiz-progress-step">
          <div className={`wiz-step-circle ${i < step ? 'done' : i === step ? 'active' : ''}`}>
            {i < step ? '✓' : i + 1}
          </div>
          <span className={`wiz-step-label ${i === step ? 'active' : ''}`}>{label}</span>
          {i < steps.length - 1 && <div className={`wiz-step-line ${i < step ? 'done' : ''}`} />}
        </div>
      ))}
    </div>
  );
};

// ── Step 1: Channel ───────────────────────────────────────────────────────────
const Step1Channel = ({ data, setData }) => (
  <div className="wiz-step-body">
    <h3 className="wiz-step-title">Choose Channel</h3>
    <p className="wiz-step-sub">Select how you want to reach your audience</p>
    <div className="wiz-channel-grid">
      {CHANNELS.map(ch => (
        <div
          key={ch.id}
          className={`wiz-channel-card ${data.type === ch.id ? 'selected' : ''}`}
          onClick={() => setData({ ...data, type: ch.id })}
        >
          <span className="wiz-channel-icon">{ch.icon}</span>
          <p className="wiz-channel-name">{ch.label}</p>
          <p className="wiz-channel-desc">{ch.desc}</p>
        </div>
      ))}
    </div>
    <div className="wiz-form-row" style={{ marginTop: 24 }}>
      <div className="wiz-form-group">
        <label>Campaign Name *</label>
        <input
          placeholder="e.g. Summer Lead Blast"
          value={data.name}
          onChange={e => setData({ ...data, name: e.target.value })}
        />
      </div>
      <div className="wiz-form-group">
        <label>Status</label>
        <select value={data.status} onChange={e => setData({ ...data, status: e.target.value })}>
          <option>Draft</option>
          <option>Active</option>
        </select>
      </div>
    </div>
  </div>
);

// ── Step 2: Audience ──────────────────────────────────────────────────────────
const Step2Audience = ({ data, setData }) => {
  const toggleSource = (src) => {
    const current = data.audience?.sources || [];
    const updated = current.includes(src) ? current.filter(s => s !== src) : [...current, src];
    setData({ ...data, audience: { ...data.audience, sources: updated } });
  };
  const toggleStatus = (st) => {
    const current = data.audience?.statuses || [];
    const updated = current.includes(st) ? current.filter(s => s !== st) : [...current, st];
    setData({ ...data, audience: { ...data.audience, statuses: updated } });
  };

  const aud = data.audience || {};
  const sourceCount = (aud.sources || []).length;
  const statusCount = (aud.statuses || []).length;
  const estimatedReach = sourceCount === 0 && statusCount === 0 ? 'All leads' : `Filtered leads`;

  return (
    <div className="wiz-step-body">
      <h3 className="wiz-step-title">Define Audience</h3>
      <p className="wiz-step-sub">Filter which leads will receive this campaign</p>

      <div className="wiz-audience-grid">
        <div className="wiz-audience-section">
          <label className="wiz-filter-label">Lead Sources</label>
          <p className="wiz-filter-hint">Leave blank to include all sources</p>
          <div className="wiz-tag-grid">
            {SOURCES.map(src => (
              <button
                key={src}
                type="button"
                className={`wiz-tag ${(aud.sources || []).includes(src) ? 'selected' : ''}`}
                onClick={() => toggleSource(src)}
              >
                {src}
              </button>
            ))}
          </div>
        </div>

        <div className="wiz-audience-section">
          <label className="wiz-filter-label">Lead Status</label>
          <p className="wiz-filter-hint">Target leads at a specific stage</p>
          <div className="wiz-tag-grid">
            {STATUSES.map(st => (
              <button
                key={st}
                type="button"
                className={`wiz-tag ${(aud.statuses || []).includes(st) ? 'selected' : ''}`}
                onClick={() => toggleStatus(st)}
              >
                {st}
              </button>
            ))}
          </div>
        </div>

        <div className="wiz-audience-section">
          <label className="wiz-filter-label">Score Range</label>
          <p className="wiz-filter-hint">Target by lead quality</p>
          <div className="wiz-tag-grid">
            {SCORE_RANGES.map(r => (
              <button
                key={r.label}
                type="button"
                className={`wiz-tag ${aud.scoreLabel === r.label ? 'selected' : ''}`}
                onClick={() => setData({ ...data, audience: { ...aud, scoreLabel: r.label, scoreMin: r.min, scoreMax: r.max } })}
              >
                {r.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="wiz-audience-reach">
        <span className="wiz-reach-icon">👥</span>
        <p className="wiz-reach-text">Estimated reach: <strong>{estimatedReach}</strong></p>
      </div>
    </div>
  );
};

// ── Step 3: Message ───────────────────────────────────────────────────────────
const Step3Message = ({ data, setData }) => {
  const templates = TEMPLATES[data.type] || TEMPLATES.WhatsApp;
  const [charCount, setCharCount] = useState((data.message || '').length);

  const insertVariable = (v) => {
    const newMsg = (data.message || '') + v;
    setData({ ...data, message: newMsg });
    setCharCount(newMsg.length);
  };

  const applyTemplate = (t) => {
    setData({ ...data, message: t.body });
    setCharCount(t.body.length);
  };

  return (
    <div className="wiz-step-body">
      <h3 className="wiz-step-title">Craft Your Message</h3>
      <p className="wiz-step-sub">Personalize your message using dynamic variables</p>

      <div className="wiz-message-layout">
        <div className="wiz-message-left">
          <div className="wiz-form-group">
            <label>Quick Templates</label>
            <div className="wiz-template-list">
              {templates.map(t => (
                <button key={t.id} type="button" className="wiz-template-btn" onClick={() => applyTemplate(t)}>
                  <span className="wiz-tmpl-label">{t.label}</span>
                  <span className="wiz-tmpl-preview">{t.body.slice(0, 60)}…</span>
                </button>
              ))}
            </div>
          </div>

          <div className="wiz-form-group" style={{ marginTop: 16 }}>
            <label>Insert Variable</label>
            <div className="wiz-var-btns">
              {VARIABLES.map(v => (
                <button key={v} type="button" className="wiz-var-btn" onClick={() => insertVariable(v)}>{v}</button>
              ))}
            </div>
          </div>
        </div>

        <div className="wiz-message-right">
          <div className="wiz-form-group" style={{ flex: 1 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
              <label>Message *</label>
              <span className="wiz-char-count">{charCount} chars</span>
            </div>
            <textarea
              className="wiz-message-textarea"
              placeholder={`Write your ${data.type} message here… Use {{name}} for personalization`}
              value={data.message || ''}
              onChange={e => { setData({ ...data, message: e.target.value }); setCharCount(e.target.value.length); }}
              rows={8}
            />
          </div>

          {/* Preview */}
          {data.message && (
            <div className="wiz-preview-box">
              <p className="wiz-preview-label">Preview</p>
              <div className={`wiz-msg-bubble ${data.type?.toLowerCase()}`}>
                {(data.message || '').replace('{{name}}', 'Rahul').replace('{{company}}', 'Acme Corp').replace('{{source}}', 'Meta Ads')}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* AI Generator */}
      <div style={{ marginTop: 16 }}>
        <AIMessageGenerator
          channel={data.type}
          onSelect={body => { setData({ ...data, message: body }); setCharCount(body.length); }}
        />
      </div>
    </div>
  );
};

// ── Step 4: Schedule ──────────────────────────────────────────────────────────
const Step4Schedule = ({ data, setData, authFetch }) => {
  const sched = data.schedule || { type: 'immediate' };
  const [sendTimeRec, setSendTimeRec] = useState(null);
  const [loadingTime, setLoadingTime] = useState(!!authFetch);

  useEffect(() => {
    if (!authFetch) return;
    authFetch(`${API}/api/ai/optimal-send-time`)
      .then(r => r.ok ? r.json() : null)
      .then(d => { if (d) setSendTimeRec(d); })
      .catch(() => {})
      .finally(() => setLoadingTime(false));
  }, []);

  return (
    <div className="wiz-step-body">
      <h3 className="wiz-step-title">Schedule Campaign</h3>
      <p className="wiz-step-sub">Choose when to send your campaign</p>

      <div className="wiz-schedule-options">
        {[
          { id: 'immediate', label: '⚡ Send Immediately', desc: 'Messages go out as soon as you launch' },
          { id: 'scheduled', label: '🕐 Schedule for Later', desc: 'Pick a specific date and time' },
          { id: 'recurring', label: '🔁 Recurring', desc: 'Automatically send on a repeating schedule' },
        ].map(opt => (
          <div
            key={opt.id}
            className={`wiz-sched-card ${sched.type === opt.id ? 'selected' : ''}`}
            onClick={() => setData({ ...data, schedule: { ...sched, type: opt.id } })}
          >
            <p className="wiz-sched-label">{opt.label}</p>
            <p className="wiz-sched-desc">{opt.desc}</p>
          </div>
        ))}
      </div>

      {sched.type === 'scheduled' && (
        <div className="wiz-form-row" style={{ marginTop: 20 }}>
          <div className="wiz-form-group">
            <label>Date</label>
            <input type="date" value={sched.date || ''} onChange={e => setData({ ...data, schedule: { ...sched, date: e.target.value } })} />
          </div>
          <div className="wiz-form-group">
            <label>Time</label>
            <input type="time" value={sched.time || ''} onChange={e => setData({ ...data, schedule: { ...sched, time: e.target.value } })} />
          </div>
        </div>
      )}

      {sched.type === 'recurring' && (
        <div className="wiz-form-row" style={{ marginTop: 20 }}>
          <div className="wiz-form-group">
            <label>Repeat Every</label>
            <select value={sched.repeat || 'weekly'} onChange={e => setData({ ...data, schedule: { ...sched, repeat: e.target.value } })}>
              <option value="daily">Daily</option>
              <option value="weekly">Weekly</option>
              <option value="monthly">Monthly</option>
            </select>
          </div>
          <div className="wiz-form-group">
            <label>Best Time (AI Suggestion)</label>
            <div className="wiz-ai-tip">
              <span>✨</span>
              <span>
                {loadingTime
                  ? 'Fetching your data…'
                  : sendTimeRec
                    ? `${sendTimeRec.recommendation} (${sendTimeRec.confidence} confidence)`
                    : 'Tuesday 10 AM is the global average peak for B2B outreach'}
              </span>
            </div>
          </div>
        </div>
      )}

      <div className="wiz-summary-card">
        <p className="wiz-summary-label">Campaign Summary</p>
        <div className="wiz-summary-rows">
          <div className="wiz-summary-row"><span>Name</span><strong>{data.name || '—'}</strong></div>
          <div className="wiz-summary-row"><span>Channel</span><strong>{data.type || '—'}</strong></div>
          <div className="wiz-summary-row"><span>Audience</span><strong>{(data.audience?.sources || []).join(', ') || 'All leads'}</strong></div>
          <div className="wiz-summary-row"><span>Schedule</span><strong>{sched.type === 'immediate' ? 'Send immediately' : sched.type === 'scheduled' ? `${sched.date || '—'} at ${sched.time || '—'}` : `Recurring ${sched.repeat || 'weekly'}`}</strong></div>
          <div className="wiz-summary-row"><span>Message</span><strong>{data.message ? `${data.message.slice(0, 50)}…` : '—'}</strong></div>
        </div>
      </div>
    </div>
  );
};

// ── Main Wizard ───────────────────────────────────────────────────────────────
const CampaignWizard = ({ onClose, onCreated }) => {
  const { authFetch } = useAuth();
  const [step, setStep] = useState(0);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [data, setData] = useState({ name: '', type: 'WhatsApp', status: 'Draft', message: '', audience: {}, schedule: { type: 'immediate' } });

  const canNext = () => {
    if (step === 0) return data.type && data.name.trim();
    if (step === 2) return data.message?.trim();
    return true;
  };

  const handleSubmit = async () => {
    setSaving(true); setError('');
    try {
      const r = await authFetch(`${API}/api/campaigns`, {
        method: 'POST',
        body: JSON.stringify({ name: data.name, type: data.type, status: data.status, source: (data.audience?.sources || []).join(',') || '', message: data.message }),
      });
      const d = await r.json();
      if (!r.ok) throw new Error(d.message || 'Failed to create campaign');
      onCreated(d);
      onClose();
    } catch (e) { setError(e.message); }
    finally { setSaving(false); }
  };

  const steps = [
    <Step1Channel data={data} setData={setData} />,
    <Step2Audience data={data} setData={setData} />,
    <Step3Message data={data} setData={setData} />,
    <Step4Schedule data={data} setData={setData} authFetch={authFetch} />,
  ];

  return (
    <div className="wiz-overlay" onClick={onClose}>
      <div className="wiz-modal" onClick={e => e.stopPropagation()}>
        <div className="wiz-modal-header">
          <div>
            <h2 className="wiz-modal-title">New Campaign</h2>
            <p className="wiz-modal-sub">Step {step + 1} of 4</p>
          </div>
          <button className="wiz-close-btn" onClick={onClose}>✕</button>
        </div>

        <WizardProgress step={step} />

        <div className="wiz-content">
          {steps[step]}
        </div>

        {error && <div className="wiz-error">⚠ {error}</div>}

        <div className="wiz-footer">
          <button className="wiz-btn-ghost" onClick={step === 0 ? onClose : () => setStep(s => s - 1)}>
            {step === 0 ? 'Cancel' : '← Back'}
          </button>
          <div style={{ display: 'flex', gap: 8 }}>
            {step < 3 ? (
              <button className="wiz-btn-primary" disabled={!canNext()} onClick={() => setStep(s => s + 1)}>
                Next →
              </button>
            ) : (
              <>
                <button className="wiz-btn-ghost" onClick={() => { setData(d => ({ ...d, status: 'Draft' })); handleSubmit(); }} disabled={saving}>
                  Save as Draft
                </button>
                <button className="wiz-btn-primary" onClick={handleSubmit} disabled={saving || !canNext()}>
                  {saving ? 'Launching…' : '🚀 Launch Campaign'}
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export default CampaignWizard;
