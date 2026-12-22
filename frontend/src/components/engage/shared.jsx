import React, { useState, useEffect } from 'react';
import { useAuth } from '../../context/AuthContext';
import { API, fmtDue, toLocalInput, tomorrowAt, TASK_TYPES, taskIcon } from './utils';
import './engage.css';

const FOLLOW_UPS = [
  { label: 'No follow-up', hours: 0 },
  { label: 'In 1 hour', hours: 1 },
  { label: 'In 4 hours', hours: 4 },
  { label: 'Tomorrow', hours: 24 },
  { label: 'In 3 days', hours: 72 },
  { label: 'Next week', hours: 168 },
];

// "I contacted this lead" — stops the response clock, logs it, optionally schedules the next step.
export const ContactedDialog = ({ lead, onClose, onDone }) => {
  const { authFetch } = useAuth();
  const [channel, setChannel] = useState('call');
  const [note, setNote] = useState('');
  const [hours, setHours] = useState(24);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const save = async () => {
    setBusy(true); setErr('');
    const r = await authFetch(`${API}/api/leads/${lead.id}/contacted`, {
      method: 'POST', body: JSON.stringify({ channel, note, followUpInHours: hours }),
    });
    setBusy(false);
    if (!r.ok) return setErr(r.data?.message || 'Could not save.');
    onDone?.(r.data);
  };

  return (
    <div className="eg-overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="eg-dialog" role="dialog" aria-modal="true" aria-labelledby="cd-title">
        <h3 id="cd-title">Log contact with {lead.name}</h3>
        <p className="sub">This stops the response timer and keeps the history in the lead's timeline.</p>
        <div className="eg-form">
          <div className="eg-label">How did you reach them?
            <div className="eg-chips">
              {['call', 'whatsapp', 'email', 'meeting', 'other'].map(c => (
                <button key={c} type="button" className={`eg-chip ${channel === c ? 'on' : ''}`} onClick={() => setChannel(c)}>
                  {c[0].toUpperCase() + c.slice(1)}
                </button>
              ))}
            </div>
          </div>
          <label className="eg-label">Notes (optional)
            <textarea className="eg-input" rows={3} value={note} onChange={e => setNote(e.target.value)} placeholder="e.g. Interested, wants pricing for 3BHK, call back Friday" />
          </label>
          <div className="eg-label">Next follow-up
            <div className="eg-chips">
              {FOLLOW_UPS.map(f => (
                <button key={f.hours} type="button" className={`eg-chip ${hours === f.hours ? 'on' : ''}`} onClick={() => setHours(f.hours)}>{f.label}</button>
              ))}
            </div>
          </div>
        </div>
        {err && <p role="alert" style={{ color: 'var(--app-red)' }}>{err}</p>}
        <div className="eg-dialog-foot">
          <button className="eg-btn" onClick={onClose}>Cancel</button>
          <button className="eg-btn primary" onClick={save} disabled={busy}>{busy ? 'Saving…' : 'Save'}</button>
        </div>
      </div>
    </div>
  );
};

// Create a task. `lead` optional; `team` lets the manager assign to someone else.
export const TaskForm = ({ lead, team, onCreated, onCancel }) => {
  const { authFetch } = useAuth();
  const [title, setTitle] = useState(lead ? `Follow up with ${lead.name}` : '');
  const [type, setType] = useState('follow_up');
  const [due, setDue] = useState(() => toLocalInput(new Date(Date.now() + 3600000)));
  const [assignedTo, setAssignedTo] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  const quick = [
    { label: 'In 1h', at: () => new Date(Date.now() + 3600000) },
    { label: 'Tomorrow 10:00', at: () => tomorrowAt(10) },
    { label: 'In 3 days', at: () => { const d = tomorrowAt(10); d.setDate(d.getDate() + 2); return d; } },
  ];

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true); setErr('');
    const r = await authFetch(`${API}/api/tasks`, {
      method: 'POST',
      body: JSON.stringify({ title, type, dueAt: new Date(due).toISOString(), leadId: lead?.id, assignedTo: assignedTo || undefined }),
    });
    setBusy(false);
    if (!r.ok) return setErr(r.data?.message || 'Could not create task.');
    onCreated?.(r.data);
  };

  return (
    <form className="eg-form" onSubmit={submit}>
      <label className="eg-label">What needs doing?
        <input className="eg-input" value={title} onChange={e => setTitle(e.target.value)} required maxLength={200} autoFocus placeholder="e.g. Send brochure" />
      </label>
      <div className="eg-chips" role="group" aria-label="Task type">
        {TASK_TYPES.map(t => (
          <button key={t.id} type="button" className={`eg-chip ${type === t.id ? 'on' : ''}`} onClick={() => setType(t.id)}><t.icon size={14} /> {t.label}</button>
        ))}
      </div>
      <div className="eg-form-row">
        <label className="eg-label">When
          <input type="datetime-local" className="eg-input" value={due} onChange={e => setDue(e.target.value)} required />
        </label>
        {team?.length > 0 ? (
          <label className="eg-label">Assign to
            <select className="eg-input" value={assignedTo} onChange={e => setAssignedTo(e.target.value)}>
              <option value="">Me</option>
              {team.map(u => <option key={u.id} value={u.id}>{u.name}</option>)}
            </select>
          </label>
        ) : <span />}
      </div>
      <div className="eg-chips">
        {quick.map(q => <button key={q.label} type="button" className="eg-chip" onClick={() => setDue(toLocalInput(q.at()))}>{q.label}</button>)}
      </div>
      {err && <p role="alert" style={{ color: 'var(--app-red)', margin: 0 }}>{err}</p>}
      <div className="eg-dialog-foot" style={{ marginTop: 4 }}>
        {onCancel && <button type="button" className="eg-btn" onClick={onCancel}>Cancel</button>}
        <button className="eg-btn primary" disabled={busy}>{busy ? 'Adding…' : 'Add task'}</button>
      </div>
    </form>
  );
};

// Compact list of tasks with complete + snooze.
export const TaskList = ({ tasks, now, onChanged, showLead = true }) => {
  const { authFetch } = useAuth();

  const patch = async (t, body) => {
    await authFetch(`${API}/api/tasks/${t.id}`, { method: 'PATCH', body: JSON.stringify(body) });
    onChanged?.();
  };

  if (!tasks.length) return null;
  return tasks.map(t => {
    const late = new Date(t.due_at).getTime() < now;
    return (
      <div key={t.id} className="eg-task">
        <input type="checkbox" checked={!!t.done_at} onChange={() => patch(t, { done: !t.done_at })} aria-label={`Complete ${t.title}`} />
        <div className="eg-task-body">
          <div className="eg-task-title">{(() => { const I = taskIcon(t.type); return <I size={15} className="eg-ico" />; })()} {t.title}</div>
          <div className={`eg-task-meta ${late && !t.done_at ? 'late' : ''}`}>
            {fmtDue(t.due_at)}{late && !t.done_at ? ' · overdue' : ''}
            {showLead && t.leads ? ` · ${t.leads.name}` : ''}
            {t.leads?.phone && <> · <a href={`tel:${t.leads.phone}`}>{t.leads.phone}</a></>}
          </div>
        </div>
        {!t.done_at && (
          <div className="eg-actions">
            <button className="eg-btn ghost" title="Snooze 1 hour" onClick={() => patch(t, { dueAt: new Date(Date.now() + 3600000).toISOString() })}>+1h</button>
            <button className="eg-btn ghost" title="Move to tomorrow 10:00" onClick={() => patch(t, { dueAt: tomorrowAt(10).toISOString() })}>Tmrw</button>
          </div>
        )}
      </div>
    );
  });
};
