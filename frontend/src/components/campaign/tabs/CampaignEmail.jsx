import React, { useState, useEffect } from 'react';
import { useAuth } from '../../../context/AuthContext';
import './CampaignTabs.css';

const API = import.meta.env.VITE_API_URL || 'http://localhost:5050';

const STEP_TYPES = [
  { value: 'email', label: 'Email', icon: '✉️' },
  { value: 'wait', label: 'Wait (days)', icon: '⏳' },
];

const StepCard = ({ step, index, onDelete }) => {
  const cfg = step.config || {};
  return (
    <div className="sequence-node animate-up" style={{ animationDelay: `${index * 0.08}s` }}>
      <div className="node-dot" />
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 12 }}>
        <div>
          <h4 style={{ fontWeight: 700, color: 'var(--app-heading)', marginBottom: 4 }}>
            {step.type === 'wait' ? `⏳ Wait ${cfg.days ?? 1} day${(cfg.days ?? 1) !== 1 ? 's' : ''}` : `✉️ ${cfg.subject || 'Email Step'}`}
          </h4>
          {step.type === 'email' && cfg.body && (
            <p style={{ fontSize: 12, color: 'var(--app-dim)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: 320 }}>
              {cfg.body}
            </p>
          )}
        </div>
        <span style={{ fontSize: 10, background: 'rgba(99,102,241,0.15)', color: 'var(--app-purple)', padding: '2px 8px', borderRadius: 4, fontWeight: 700 }}>
          Step {index + 1}
        </span>
      </div>
      <button
        onClick={() => onDelete(step.id)}
        style={{ fontSize: 12, color: 'var(--app-red)', background: 'transparent', border: '1px solid rgba(239,68,68,0.25)', borderRadius: 6, padding: '4px 12px', cursor: 'pointer' }}
      >
        Remove
      </button>
    </div>
  );
};

const CampaignEmail = ({ campaignId }) => {
  const { authFetch, isAdmin } = useAuth();
  const [steps, setSteps] = useState([]);
  const [stats, setStats] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState({ type: 'email', subject: '', body: '', days: 1 });

  useEffect(() => {
    if (!campaignId) return;
    Promise.all([loadSteps(), loadStats()]).finally(() => setLoading(false));
  }, [campaignId]);

  const loadSteps = async () => {
    try {
      const r = await authFetch(`${API}/api/campaigns/${campaignId}/steps?type=email`);
      if (r.ok) setSteps(await r.json());
    } catch (e) { console.error(e); }
  };

  const loadStats = async () => {
    try {
      const r = await authFetch(`${API}/api/campaigns/${campaignId}/stats`);
      if (r.ok) setStats(await r.json());
    } catch (e) { console.error(e); }
  };

  const handleAddStep = async (e) => {
    e.preventDefault();
    if (form.type === 'email' && !form.subject.trim()) {
      setMsg('Subject is required.'); return;
    }
    setSaving(true);
    setMsg('');
    try {
      const config = form.type === 'email'
        ? { subject: form.subject.trim(), body: form.body.trim() }
        : { days: Number(form.days) || 1 };

      const r = await authFetch(`${API}/api/campaigns/${campaignId}/steps`, {
        method: 'POST',
        body: JSON.stringify({ type: form.type, config, step_order: steps.length }),
      });
      if (!r.ok) { const d = await r.json(); throw new Error(d.message); }
      const newStep = await r.json();
      setSteps(prev => [...prev, newStep]);
      setForm({ type: 'email', subject: '', body: '', days: 1 });
      setShowForm(false);
      setMsg('✅ Step added.');
      setTimeout(() => setMsg(''), 3000);
    } catch (err) {
      setMsg(`❌ ${err.message}`);
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (stepId) => {
    setSteps(prev => prev.filter(s => s.id !== stepId));
  };

  return (
    <div className="campaign-tab-view animate-up">
      <div className="tab-header">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div>
            <h2 className="text-3xl font-bold">Email Sequence</h2>
            <p style={{ fontSize: 14, color: 'var(--app-dim)', marginTop: 4 }}>Build automated email steps for this campaign.</p>
          </div>
          {isAdmin && (
            <button
              className="btn-primary"
              style={{ padding: '10px 20px', fontSize: 14, borderRadius: 8 }}
              onClick={() => setShowForm(v => !v)}
            >
              {showForm ? '✕ Cancel' : '＋ Add Step'}
            </button>
          )}
        </div>
      </div>

      {/* Stats row */}
      {stats && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '1rem', margin: '1rem 0' }}>
          {[
            { label: 'Total Leads', value: stats.totalSent ?? '—', icon: '👥' },
            { label: 'Conversion Rate', value: stats.conversionRate != null ? `${stats.conversionRate}%` : '—', icon: '🎯' },
            { label: 'Steps', value: steps.length, icon: '📋' },
          ].map(({ label, value, icon }) => (
            <div key={label} className="clean-surface stat-card-premium">
              <div className="stat-icon-box">{icon}</div>
              <span className="premium-label">{label}</span>
              <span className="premium-value">{value}</span>
            </div>
          ))}
        </div>
      )}

      {msg && (
        <div style={{ padding: '10px 16px', borderRadius: 8, marginBottom: '1rem', fontSize: 14,
          background: msg.startsWith('✅') ? 'rgba(34,197,94,0.1)' : 'rgba(239,68,68,0.1)',
          color: msg.startsWith('✅') ? '#4ade80' : '#f87171',
          border: `1px solid ${msg.startsWith('✅') ? 'rgba(34,197,94,0.2)' : 'rgba(239,68,68,0.2)'}` }}>
          {msg}
        </div>
      )}

      {/* Add step form */}
      {showForm && isAdmin && (
        <form onSubmit={handleAddStep} style={{ background: 'var(--app-surface2)', border: '1px solid rgba(255,255,255,0.08)', borderRadius: 12, padding: '1.5rem', marginBottom: '1.5rem', display: 'flex', flexDirection: 'column', gap: '1rem' }}>
          <h3 style={{ fontWeight: 700, color: 'var(--app-heading)', marginBottom: 4 }}>New Step</h3>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem' }}>
            <div>
              <label style={{ fontSize: 12, color: 'var(--app-muted)', display: 'block', marginBottom: 6 }}>Step Type</label>
              <select
                value={form.type}
                onChange={e => setForm({ ...form, type: e.target.value })}
                style={{ width: '100%', background: 'var(--app-bg)', border: '1px solid rgba(255,255,255,0.1)', borderRadius: 8, padding: '10px 12px', color: 'var(--app-heading)', fontSize: 14 }}
              >
                {STEP_TYPES.map(t => <option key={t.value} value={t.value}>{t.icon} {t.label}</option>)}
              </select>
            </div>
            {form.type === 'wait' && (
              <div>
                <label style={{ fontSize: 12, color: 'var(--app-muted)', display: 'block', marginBottom: 6 }}>Days to Wait</label>
                <input
                  type="number" min="1" max="60"
                  value={form.days}
                  onChange={e => setForm({ ...form, days: e.target.value })}
                  style={{ width: '100%', background: 'var(--app-bg)', border: '1px solid rgba(255,255,255,0.1)', borderRadius: 8, padding: '10px 12px', color: 'var(--app-heading)', fontSize: 14 }}
                />
              </div>
            )}
          </div>

          {form.type === 'email' && (
            <>
              <div>
                <label style={{ fontSize: 12, color: 'var(--app-muted)', display: 'block', marginBottom: 6 }}>Subject *</label>
                <input
                  type="text"
                  value={form.subject}
                  onChange={e => setForm({ ...form, subject: e.target.value })}
                  placeholder="e.g. Your floor plans are ready"
                  style={{ width: '100%', background: 'var(--app-bg)', border: '1px solid rgba(255,255,255,0.1)', borderRadius: 8, padding: '10px 12px', color: 'var(--app-heading)', fontSize: 14, boxSizing: 'border-box' }}
                  required
                />
              </div>
              <div>
                <label style={{ fontSize: 12, color: 'var(--app-muted)', display: 'block', marginBottom: 6 }}>Body</label>
                <textarea
                  value={form.body}
                  onChange={e => setForm({ ...form, body: e.target.value })}
                  placeholder="Hi {name}, thanks for joining..."
                  rows={4}
                  style={{ width: '100%', background: 'var(--app-bg)', border: '1px solid rgba(255,255,255,0.1)', borderRadius: 8, padding: '10px 12px', color: 'var(--app-heading)', fontSize: 14, resize: 'vertical', boxSizing: 'border-box' }}
                />
              </div>
            </>
          )}

          <div style={{ display: 'flex', gap: 12, justifyContent: 'flex-end' }}>
            <button type="button" onClick={() => setShowForm(false)} style={{ padding: '10px 20px', background: 'transparent', border: '1px solid rgba(255,255,255,0.1)', color: 'var(--app-muted)', borderRadius: 8, cursor: 'pointer', fontSize: 14 }}>Cancel</button>
            <button type="submit" disabled={saving} style={{ padding: '10px 24px', background: 'var(--app-accent)', color: '#fff', border: 'none', borderRadius: 8, fontWeight: 600, cursor: 'pointer', fontSize: 14 }}>
              {saving ? 'Saving…' : 'Add Step'}
            </button>
          </div>
        </form>
      )}

      {/* Steps list */}
      {loading ? (
        <div style={{ textAlign: 'center', padding: '3rem', color: 'var(--app-dim)' }}>Loading steps…</div>
      ) : steps.length === 0 ? (
        <div className="camp-empty" style={{ textAlign: 'center', padding: '3rem' }}>
          <span style={{ fontSize: 40, display: 'block', marginBottom: 12, opacity: 0.5 }}>✉️</span>
          <h3 style={{ color: 'var(--app-heading)', marginBottom: 8 }}>No steps yet</h3>
          <p style={{ color: 'var(--app-dim)', fontSize: 14 }}>
            {isAdmin ? 'Click "Add Step" to build your email sequence.' : 'No email steps configured for this campaign yet.'}
          </p>
        </div>
      ) : (
        <div className="sequence-container">
          {steps.map((step, i) => (
            <StepCard key={step.id} step={step} index={i} onDelete={isAdmin ? handleDelete : undefined} />
          ))}
        </div>
      )}
    </div>
  );
};

export default CampaignEmail;
