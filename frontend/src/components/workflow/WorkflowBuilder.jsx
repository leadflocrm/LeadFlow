import React, { useState, useEffect } from 'react';
import { useAuth } from '../../context/AuthContext';
import './WorkflowBuilder.css';

const API = import.meta.env.VITE_API_URL || 'http://localhost:5050';

// ── Config Maps ───────────────────────────────────────────────────────────────
const TRIGGERS = [
  { id: 'lead_created',       label: 'New Lead Created',          icon: '⚡', color: '#6366f1', desc: 'Fires when any new lead enters the system' },
  { id: 'lead_status_change', label: 'Lead Status Changed',       icon: '🔄', color: '#f59e0b', desc: 'Fires when a lead moves to a specific stage' },
  { id: 'lead_score_drop',    label: 'Lead Score Drops',          icon: '📉', color: '#ef4444', desc: 'Fires when score falls below a threshold' },
  { id: 'follow_up_overdue',  label: 'Follow-up Overdue',         icon: '⏰', color: '#f97316', desc: 'Fires when a follow-up deadline is missed' },
  { id: 'campaign_sent',      label: 'Campaign Message Sent',     icon: '📤', color: '#8b5cf6', desc: 'Fires after a campaign message is delivered' },
  { id: 'lead_replied',       label: 'Lead Replies to Message',   icon: '💬', color: '#10b981', desc: 'Fires when a lead responds via WhatsApp/Email' },
];

const ACTIONS = [
  { id: 'send_whatsapp', label: 'Send WhatsApp',       icon: '💬', color: '#25D366' },
  { id: 'send_email',    label: 'Send Email',           icon: '✉️',  color: '#6366f1' },
  { id: 'send_sms',      label: 'Send SMS',             icon: '📱', color: '#3b82f6' },
  { id: 'assign_agent',  label: 'Assign to Agent',      icon: '👤', color: '#f59e0b' },
  { id: 'move_status',   label: 'Move to Stage',        icon: '🏷️',  color: '#a78bfa' },
  { id: 'add_tag',       label: 'Add Tag',              icon: '🏷',  color: '#34d399' },
  { id: 'add_note',      label: 'Add Note',             icon: '📝', color: '#9ca3af' },
  { id: 'wait',          label: 'Wait / Delay',         icon: '⏳', color: '#71717a' },
  { id: 'notify_admin',  label: 'Notify Admin',         icon: '🔔', color: '#f43f5e' },
];

const STATUSES = ['New', 'Contacted', 'In Progress', 'Closed', 'Lost'];
const DELAYS = [
  { label: '15 minutes', value: 15 },
  { label: '1 hour', value: 60 },
  { label: '3 hours', value: 180 },
  { label: '1 day', value: 1440 },
  { label: '2 days', value: 2880 },
  { label: '1 week', value: 10080 },
];

// ── Status badge ──────────────────────────────────────────────────────────────
const StatusBadge = ({ active }) => (
  <span className={`wf-status-badge ${active ? 'active' : 'paused'}`}>
    <span className="wf-status-dot" />
    {active ? 'Active' : 'Paused'}
  </span>
);

// ── Action Step Config ────────────────────────────────────────────────────────
const ActionStepConfig = ({ step, onUpdate }) => {
  const common = (field, placeholder, type = 'text') => (
    <input
      className="wf-step-input"
      type={type}
      placeholder={placeholder}
      value={step[field] || ''}
      onChange={e => onUpdate(step.id, field, e.target.value)}
    />
  );

  switch (step.type) {
    case 'send_whatsapp':
    case 'send_email':
    case 'send_sms':
      return (
        <div className="wf-step-config">
          <textarea
            className="wf-step-textarea"
            placeholder="Message content… use {{name}}, {{company}}"
            value={step.message || ''}
            onChange={e => onUpdate(step.id, 'message', e.target.value)}
            rows={3}
          />
        </div>
      );
    case 'move_status':
      return (
        <div className="wf-step-config">
          <select className="wf-step-select" value={step.stage || 'Contacted'} onChange={e => onUpdate(step.id, 'stage', e.target.value)}>
            {STATUSES.map(s => <option key={s}>{s}</option>)}
          </select>
        </div>
      );
    case 'wait':
      return (
        <div className="wf-step-config">
          <select className="wf-step-select" value={step.delay || 60} onChange={e => onUpdate(step.id, 'delay', Number(e.target.value))}>
            {DELAYS.map(d => <option key={d.value} value={d.value}>{d.label}</option>)}
          </select>
        </div>
      );
    case 'add_tag':
      return <div className="wf-step-config">{common('tag', 'e.g. hot-lead, vip, demo-done')}</div>;
    case 'add_note':
      return (
        <div className="wf-step-config">
          <textarea className="wf-step-textarea" placeholder="Note to add to the lead…" value={step.note || ''} onChange={e => onUpdate(step.id, 'note', e.target.value)} rows={2} />
        </div>
      );
    case 'notify_admin':
      return <div className="wf-step-config">{common('notifyMsg', 'Notification message…')}</div>;
    case 'assign_agent':
      return <div className="wf-step-config">{common('agentNote', 'Optional note for assignment reason…')}</div>;
    default:
      return null;
  }
};

// ── Workflow Editor Modal ─────────────────────────────────────────────────────
const WorkflowEditor = ({ workflow, onClose, onSaved, authFetch }) => {
  const isEdit = !!(workflow && workflow.id);
  const [name, setName] = useState(workflow?.name || '');
  const [triggerId, setTriggerId] = useState(workflow?.trigger || 'lead_created');
  const [steps, setSteps] = useState(
    (workflow?.steps || []).map((s, i) => ({ ...s, id: s.id || i + 1 }))
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const addAction = (actionId) => {
    setSteps(prev => [...prev, { id: Date.now(), type: actionId }]);
  };

  const updateStep = (id, field, value) => {
    setSteps(prev => prev.map(s => s.id === id ? { ...s, [field]: value } : s));
  };

  const removeStep = (id) => setSteps(prev => prev.filter(s => s.id !== id));

  const moveStep = (idx, dir) => {
    const arr = [...steps];
    const target = idx + dir;
    if (target < 0 || target >= arr.length) return;
    [arr[idx], arr[target]] = [arr[target], arr[idx]];
    setSteps(arr);
  };

  const handleSave = async () => {
    if (!name.trim()) return setError('Workflow name is required.');
    if (steps.length === 0) return setError('Add at least one action step.');
    setSaving(true); setError('');
    try {
      const url = isEdit ? `${API}/api/workflows/${workflow.id}` : `${API}/api/workflows`;
      const r = await authFetch(url, {
        method: isEdit ? 'PATCH' : 'POST',
        body: JSON.stringify({ name, trigger: triggerId, steps }),
      });
      const data = await r.json();
      if (!r.ok) throw new Error(data.message || 'Save failed');
      onSaved(data, isEdit);
      onClose();
    } catch (e) { setError(e.message); }
    finally { setSaving(false); }
  };

  const trigger = TRIGGERS.find(t => t.id === triggerId);

  return (
    <div className="wf-overlay" onClick={onClose}>
      <div className="wf-editor" onClick={e => e.stopPropagation()}>
        {/* Header */}
        <div className="wf-editor-header">
          <div>
            <h2 className="wf-editor-title">{isEdit ? 'Edit Workflow' : 'New Workflow'}</h2>
            <p className="wf-editor-sub">Build an automated action sequence</p>
          </div>
          <button className="wf-editor-close" onClick={onClose}>✕</button>
        </div>

        <div className="wf-editor-body">
          {/* Left: Config */}
          <div className="wf-editor-left">
            {/* Name */}
            <div className="wf-editor-section">
              <label className="wf-section-label">Workflow Name</label>
              <input
                className="wf-name-input"
                placeholder="e.g. Meta Ads Follow-up Sequence"
                value={name}
                onChange={e => setName(e.target.value)}
                autoFocus
              />
            </div>

            {/* Trigger */}
            <div className="wf-editor-section">
              <label className="wf-section-label">Trigger</label>
              <p className="wf-section-hint">What starts this workflow?</p>
              <div className="wf-trigger-grid">
                {TRIGGERS.map(t => (
                  <div
                    key={t.id}
                    className={`wf-trigger-card ${triggerId === t.id ? 'selected' : ''}`}
                    onClick={() => setTriggerId(t.id)}
                    style={{ '--tc': t.color }}
                  >
                    <span className="wf-trigger-icon">{t.icon}</span>
                    <div>
                      <p className="wf-trigger-label">{t.label}</p>
                      <p className="wf-trigger-desc">{t.desc}</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Action Palette */}
            <div className="wf-editor-section">
              <label className="wf-section-label">Add Action</label>
              <div className="wf-action-palette">
                {ACTIONS.map(a => (
                  <button
                    key={a.id}
                    className="wf-palette-btn"
                    style={{ '--ac': a.color }}
                    onClick={() => addAction(a.id)}
                    title={a.label}
                  >
                    <span>{a.icon}</span>
                    <span>{a.label}</span>
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Right: Step Flow */}
          <div className="wf-editor-right">
            <label className="wf-section-label">Automation Flow</label>

            {/* Trigger pill */}
            <div className="wf-flow-trigger" style={{ '--tc': trigger?.color || '#8b5cf6' }}>
              <span className="wf-flow-icon">{trigger?.icon}</span>
              <div>
                <p className="wf-flow-trigger-label">TRIGGER</p>
                <p className="wf-flow-trigger-name">{trigger?.label}</p>
              </div>
            </div>

            {steps.length > 0 && <div className="wf-flow-connector" />}

            {/* Steps */}
            <div className="wf-flow-steps">
              {steps.map((step, idx) => {
                const actionDef = ACTIONS.find(a => a.id === step.type);
                return (
                  <div key={step.id} className="wf-flow-step-wrap">
                    <div className="wf-flow-step" style={{ '--ac': actionDef?.color || '#8b5cf6' }}>
                      <div className="wf-step-top">
                        <div className="wf-step-left-info">
                          <span className="wf-step-num">{idx + 1}</span>
                          <span className="wf-step-icon">{actionDef?.icon}</span>
                          <div>
                            <p className="wf-step-label">{actionDef?.label || step.type}</p>
                          </div>
                        </div>
                        <div className="wf-step-controls">
                          <button className="wf-step-move" onClick={() => moveStep(idx, -1)} disabled={idx === 0} title="Move up">↑</button>
                          <button className="wf-step-move" onClick={() => moveStep(idx, 1)} disabled={idx === steps.length - 1} title="Move down">↓</button>
                          <button className="wf-step-remove" onClick={() => removeStep(step.id)} title="Remove">✕</button>
                        </div>
                      </div>
                      <ActionStepConfig step={step} onUpdate={updateStep} />
                    </div>
                    {idx < steps.length - 1 && <div className="wf-step-connector" />}
                  </div>
                );
              })}

              {steps.length === 0 && (
                <div className="wf-empty-flow">
                  <p>← Add actions from the left panel</p>
                  <p className="wf-empty-hint">Actions run top to bottom in sequence</p>
                </div>
              )}
            </div>
          </div>
        </div>

        {error && <div className="wf-error">⚠ {error}</div>}

        <div className="wf-editor-footer">
          <button className="wf-btn-ghost" onClick={onClose}>Cancel</button>
          <button className="wf-btn-primary" onClick={handleSave} disabled={saving}>
            {saving ? 'Saving…' : isEdit ? '✓ Save Changes' : '⚡ Create Workflow'}
          </button>
        </div>
      </div>
    </div>
  );
};

// ── Workflow Card ─────────────────────────────────────────────────────────────
const WorkflowCard = ({ wf, onEdit, onToggle, onDelete }) => {
  const trigger = TRIGGERS.find(t => t.id === wf.trigger);
  const steps = wf.steps || [];

  return (
    <div className={`wf-card ${!wf.is_active ? 'wf-card-paused' : ''}`}>
      <div className="wf-card-header">
        <div className="wf-card-title-row">
          <span className="wf-card-trigger-icon" style={{ background: `${trigger?.color}18`, color: trigger?.color }}>
            {trigger?.icon || '⚡'}
          </span>
          <div>
            <h3 className="wf-card-name">{wf.name}</h3>
            <p className="wf-card-trigger">{trigger?.label || wf.trigger}</p>
          </div>
        </div>
        <StatusBadge active={wf.is_active} />
      </div>

      {/* Step pills */}
      <div className="wf-card-steps">
        {steps.slice(0, 4).map((s, i) => {
          const a = ACTIONS.find(ac => ac.id === s.type);
          return (
            <React.Fragment key={i}>
              <span className="wf-step-pill" style={{ '--ac': a?.color || '#8b5cf6' }}>
                {a?.icon} {a?.label || s.type}
              </span>
              {i < Math.min(steps.length, 4) - 1 && <span className="wf-step-arrow">→</span>}
            </React.Fragment>
          );
        })}
        {steps.length > 4 && <span className="wf-step-more">+{steps.length - 4} more</span>}
      </div>

      {/* Footer */}
      <div className="wf-card-footer">
        <div className="wf-card-meta">
          <span>{steps.length} action{steps.length !== 1 ? 's' : ''}</span>
          {wf.run_count > 0 && <span>• Ran {wf.run_count} time{wf.run_count !== 1 ? 's' : ''}</span>}
        </div>
        <div className="wf-card-actions">
          <button className="wf-action-btn" onClick={() => onEdit(wf)} title="Edit">✎</button>
          <button className="wf-action-btn danger" onClick={() => onDelete(wf.id)} title="Delete">🗑</button>
          <label className="wf-toggle" title={wf.is_active ? 'Pause' : 'Activate'}>
            <input type="checkbox" checked={!!wf.is_active} onChange={() => onToggle(wf)} />
            <span className="wf-toggle-track">
              <span className="wf-toggle-thumb" />
            </span>
          </label>
        </div>
      </div>
    </div>
  );
};

// ── Main WorkflowBuilder ──────────────────────────────────────────────────────
const WorkflowBuilder = () => {
  const { authFetch } = useAuth();
  const [workflows, setWorkflows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showEditor, setShowEditor] = useState(false);
  const [editingWf, setEditingWf] = useState(null);
  const [filter, setFilter] = useState('all');
  const [aiSuggestions, setAiSuggestions] = useState([]);

  useEffect(() => {
    fetchWorkflows();
    fetchAiSuggestions();
  }, []);

  const fetchWorkflows = async () => {
    setLoading(true);
    try {
      const r = await authFetch(`${API}/api/workflows`);
      if (r.ok) setWorkflows(await r.json());
    } catch (e) { console.error(e); }
    finally { setLoading(false); }
  };

  const fetchAiSuggestions = async () => {
    try {
      const r = await authFetch(`${API}/api/ai/workflow-suggestions`);
      if (r.ok) {
        const data = await r.json();
        setAiSuggestions(data.suggestions || []);
      }
    } catch {/* silent */}
  };

  const handleSaved = (data, isEdit) => {
    if (isEdit) setWorkflows(prev => prev.map(w => w.id === data.id ? data : w));
    else setWorkflows(prev => [data, ...prev]);
  };

  const handleToggle = async (wf) => {
    try {
      const r = await authFetch(`${API}/api/workflows/${wf.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ is_active: !wf.is_active }),
      });
      if (r.ok) setWorkflows(prev => prev.map(w => w.id === wf.id ? { ...w, is_active: !wf.is_active } : w));
    } catch (e) { console.error(e); }
  };

  const handleDelete = async (id) => {
    if (!window.confirm('Delete this workflow?')) return;
    try {
      await authFetch(`${API}/api/workflows/${id}`, { method: 'DELETE' });
      setWorkflows(prev => prev.filter(w => w.id !== id));
    } catch (e) { console.error(e); }
  };

  const filtered = workflows.filter(w => {
    if (filter === 'active') return w.is_active;
    if (filter === 'paused') return !w.is_active;
    return true;
  });

  const activeCount = workflows.filter(w => w.is_active).length;

  return (
    <div className="wf-page">
      {/* Header */}
      <div className="wf-page-header">
        <div className="wf-header-left">
          <h1 className="wf-page-title">Workflow Automation</h1>
          <p className="wf-page-sub">Build automated sequences that run 24/7 without manual effort</p>
        </div>
        <button className="wf-create-btn" onClick={() => { setEditingWf(null); setShowEditor(true); }}>
          ⚡ New Workflow
        </button>
      </div>

      {/* Stats row */}
      <div className="wf-stats-row">
        <div className="wf-stat">
          <span className="wf-stat-val" style={{ color: '#818cf8' }}>{workflows.length}</span>
          <span className="wf-stat-label">Total</span>
        </div>
        <div className="wf-stat-div" />
        <div className="wf-stat">
          <span className="wf-stat-val" style={{ color: '#34d399' }}>{activeCount}</span>
          <span className="wf-stat-label">Active</span>
        </div>
        <div className="wf-stat-div" />
        <div className="wf-stat">
          <span className="wf-stat-val" style={{ color: '#fbbf24' }}>{workflows.length - activeCount}</span>
          <span className="wf-stat-label">Paused</span>
        </div>
        <div className="wf-stat-div" />
        <div className="wf-stat">
          <span className="wf-stat-val" style={{ color: '#a78bfa' }}>
            {workflows.reduce((a, w) => a + (w.run_count || 0), 0)}
          </span>
          <span className="wf-stat-label">Total Runs</span>
        </div>

        {/* Filter pills */}
        <div className="wf-filter-pills">
          {['all', 'active', 'paused'].map(f => (
            <button key={f} className={`wf-filter-pill ${filter === f ? 'active' : ''}`} onClick={() => setFilter(f)}>
              {f.charAt(0).toUpperCase() + f.slice(1)}
            </button>
          ))}
        </div>
      </div>

      {/* Content */}
      {loading ? (
        <div className="wf-loading">Loading workflows…</div>
      ) : filtered.length === 0 ? (
        <div className="wf-empty">
          <div className="wf-empty-icon">⚡</div>
          <h2>No workflows {filter !== 'all' ? `(${filter})` : 'yet'}</h2>
          <p>Create a workflow to automate your lead follow-up sequences</p>
          <button className="wf-create-btn" onClick={() => { setEditingWf(null); setShowEditor(true); }}>
            + Create First Workflow
          </button>
          {aiSuggestions.length > 0 && (
            <div className="wf-ai-suggestions">
              <p className="wf-ai-suggestions-title">✨ AI Recommends for Your Data</p>
              {aiSuggestions.map((s, i) => (
                <div
                  key={i}
                  className="wf-ai-sug-card"
                  onClick={() => {
                    setEditingWf({ name: s.name, trigger: s.trigger, steps: s.steps || [], is_active: false });
                    setShowEditor(true);
                  }}
                >
                  <p className="wf-ai-sug-name">{s.name}</p>
                  <p className="wf-ai-sug-reason">{s.reason} — <span>Use template →</span></p>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : (
        <div className="wf-grid">
          {filtered.map(wf => (
            <WorkflowCard
              key={wf.id}
              wf={wf}
              onEdit={wf => { setEditingWf(wf); setShowEditor(true); }}
              onToggle={handleToggle}
              onDelete={handleDelete}
            />
          ))}
        </div>
      )}

      {/* Template Suggestions */}
      {workflows.length === 0 && !loading && (
        <div className="wf-templates">
          <p className="wf-templates-title">🚀 Quick-Start Templates</p>
          <div className="wf-template-grid">
            {[
              { name: 'New Lead Welcome', trigger: 'lead_created', steps: [{ id: 1, type: 'send_whatsapp', message: 'Hi {{name}} 👋, welcome! We received your inquiry and will reach out within 24 hours.' }, { id: 2, type: 'wait', delay: 1440 }, { id: 3, type: 'assign_agent' }] },
              { name: 'Overdue Follow-up', trigger: 'follow_up_overdue', steps: [{ id: 1, type: 'send_whatsapp', message: 'Hi {{name}}, just checking in! We haven\'t heard from you. Still interested?' }, { id: 2, type: 'notify_admin', notifyMsg: 'Overdue lead needs attention' }] },
              { name: 'Hot Lead Escalation', trigger: 'lead_replied', steps: [{ id: 1, type: 'move_status', stage: 'In Progress' }, { id: 2, type: 'notify_admin', notifyMsg: '🔥 Lead replied! Take action now.' }] },
            ].map((t, i) => (
              <div key={i} className="wf-template-card" onClick={() => { setEditingWf({ ...t, id: null, is_active: false }); setShowEditor(true); }}>
                <p className="wf-template-name">{t.name}</p>
                <p className="wf-template-steps">{t.steps.length} steps · Use template →</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Editor Modal */}
      {showEditor && (
        <WorkflowEditor
          workflow={editingWf}
          onClose={() => { setShowEditor(false); setEditingWf(null); }}
          onSaved={handleSaved}
          authFetch={authFetch}
        />
      )}
    </div>
  );
};

export default WorkflowBuilder;
