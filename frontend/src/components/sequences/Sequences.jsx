import React, { useState, useEffect, useCallback } from 'react';
import { Plus, Repeat, Trash2, Pencil, ArrowUp, ArrowDown, Users, Play, Pause, MessageCircle, Mail, CheckSquare, X, Tag, Bell } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { API } from '../engage/utils';
import '../engage/engage.css';
import './Sequences.css';
import PageSkeleton from '../ui/PageSkeleton';

const CHANNEL = {
  whatsapp: { label: 'WhatsApp', icon: MessageCircle },
  email: { label: 'Email', icon: Mail },
  task: { label: 'Task for the team', icon: CheckSquare },
  status: { label: 'Change status', icon: Tag },
  notify: { label: 'Alert someone', icon: Bell },
};
const UNITS = [{ id: 'm', label: 'minutes', mins: 1 }, { id: 'h', label: 'hours', mins: 60 }, { id: 'd', label: 'days', mins: 1440 }];
const toUnit = (mins) => (mins && mins % 1440 === 0 ? { n: mins / 1440, u: 'd' } : mins && mins % 60 === 0 ? { n: mins / 60, u: 'h' } : { n: mins || 0, u: 'm' });
const waitText = (mins) => {
  if (!mins) return 'Immediately';
  const { n, u } = toUnit(mins);
  return `Wait ${n} ${UNITS.find(x => x.id === u).label.replace(/s$/, n === 1 ? '' : 's')}`;
};
const hours = Array.from({ length: 24 }, (_, h) => ({ h, label: `${String(h).padStart(2, '0')}:00` }));
const REASONS = { replied: 'Replied', won: 'Won', lost: 'Lost', opted_out: 'Opted out', manual: 'Stopped by user', sequence_deleted: 'Sequence deleted', lead_deleted: 'Lead deleted' };
const VARS = ['{{first_name}}', '{{name}}', '{{company}}', '{{my_company}}'];

const blankStep = (channel = 'whatsapp', delayMinutes = 0) => ({ id: `s${Date.now()}${Math.random().toString(36).slice(2, 6)}`, channel, delayMinutes,
  templateName: '', language: 'en', text: '', subject: '', body: '', title: '' });

const TEMPLATES = [
  { name: 'New lead welcome', trigger: 'lead_created', steps: [
    { channel: 'whatsapp', delayMinutes: 0 },
    { channel: 'task', delayMinutes: 60, title: 'Call {{name}}' },
    { channel: 'email', delayMinutes: 1440, subject: 'Following up, {{first_name}}', body: 'Hi {{first_name}},\n\nThanks for your interest. Is there a good time for a quick call?\n\n— {{my_company}}' },
    { channel: 'whatsapp', delayMinutes: 4320 },
  ] },
  { name: 'Re-engage cold leads', trigger: 'manual', steps: [
    { channel: 'whatsapp', delayMinutes: 0 },
    { channel: 'email', delayMinutes: 2880, subject: 'Still interested, {{first_name}}?', body: 'Hi {{first_name}},\n\nJust checking in — happy to help whenever you are ready.\n\n— {{my_company}}' },
  ] },
];

// ─── Step editor ─────────────────────────────────────────────────────────────
const StepCard = ({ step, index, count, templates, statuses, onChange, onMove, onRemove }) => {
  const { n, u } = toUnit(step.delayMinutes);
  const set = (patch) => onChange({ ...step, ...patch });
  const setDelay = (num, unit) => set({ delayMinutes: Math.max(0, Math.round(Number(num || 0) * UNITS.find(x => x.id === unit).mins)) });
  const Icon = CHANNEL[step.channel].icon;
  const tpl = templates.find(t => t.name === step.templateName);

  return (
    <li className="sq-step">
      <div className="sq-wait">
        <span className="sq-dot" aria-hidden="true" />
        <label>{index === 0 ? 'After enrolling,' : 'Then,'}{' '}
          <input type="number" min="0" className="eg-input sq-num" value={n} onChange={e => setDelay(e.target.value, u)} aria-label="Wait amount" />
          <select className="eg-input sq-unit" value={u} onChange={e => setDelay(n, e.target.value)} aria-label="Wait unit">
            {UNITS.map(x => <option key={x.id} value={x.id}>{x.label}</option>)}
          </select>
          {step.delayMinutes === 0 && <span className="sq-hint">(send right away)</span>}
        </label>
      </div>
      <div className="sq-card">
        <div className="sq-card-head">
          <strong><Icon size={14} /> Step {index + 1}</strong>
          <select className="eg-input" style={{ width: 'auto' }} value={step.channel} onChange={e => set({ channel: e.target.value })} aria-label="Channel">
            {Object.entries(CHANNEL).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
          </select>
          <span style={{ flex: 1 }} />
          <button className="eg-btn ghost" onClick={() => onMove(-1)} disabled={index === 0} aria-label="Move up"><ArrowUp size={14} /></button>
          <button className="eg-btn ghost" onClick={() => onMove(1)} disabled={index === count - 1} aria-label="Move down"><ArrowDown size={14} /></button>
          <button className="eg-btn ghost" onClick={onRemove} aria-label="Remove step"><Trash2 size={14} /></button>
        </div>

        {step.channel === 'whatsapp' && (
          <div className="eg-form">
            <label className="eg-label">Approved template
              <select className="eg-input" value={step.templateName || ''} onChange={e => {
                const t = templates.find(x => x.name === e.target.value);
                set({ templateName: e.target.value, language: t?.language || 'en', category: t?.category?.toLowerCase() || null, preview: t?.body || null,
                  params: /\{\{1\}\}/.test(t?.body || '') ? ['{{name}}'] : [] });
              }}>
                <option value="">Free text (only reaches people who messaged you in the last 24h)</option>
                {templates.map(t => <option key={`${t.name}-${t.language}`} value={t.name}>{t.name} · {t.language} · {String(t.category || '').toLowerCase()}</option>)}
              </select>
            </label>
            {step.templateName ? (
              <div className="sq-preview">{tpl?.body || 'Template preview unavailable.'}
                {/\{\{1\}\}/.test(tpl?.body || '') && <div className="sq-hint">{'{{1}}'} will be the lead's name.</div>}
              </div>
            ) : (
              <textarea className="eg-input" rows={3} value={step.text || ''} onChange={e => set({ text: e.target.value })} placeholder="Hi {{first_name}}, …" />
            )}
            {templates.length === 0 && <p className="sq-hint">No templates yet — create them in Meta, then use “Sync templates” in Settings → WhatsApp.</p>}
          </div>
        )}

        {step.channel === 'email' && (
          <div className="eg-form">
            <input className="eg-input" value={step.subject || ''} onChange={e => set({ subject: e.target.value })} placeholder="Subject" aria-label="Email subject" />
            <textarea className="eg-input" rows={5} value={step.body || ''} onChange={e => set({ body: e.target.value })} placeholder="Write your email…" aria-label="Email body" />
            <div className="eg-chips">
              {VARS.map(v => <button key={v} type="button" className="eg-chip" onClick={() => set({ body: `${step.body || ''}${v}` })}>{v}</button>)}
            </div>
            <p className="sq-hint">An unsubscribe link is added automatically. Links are tracked.</p>
          </div>
        )}

        {step.channel === 'status' && (
          <div className="eg-form">
            <label className="eg-label">Move the lead to
              <select className="eg-input" value={step.status || ''} onChange={e => set({ status: e.target.value })}>
                <option value="">Choose a status…</option>
                {statuses.map(st => <option key={st} value={st}>{st}</option>)}
              </select>
            </label>
            <p className="sq-hint">Moving a lead to a won or lost status ends the sequence.</p>
          </div>
        )}

        {step.channel === 'notify' && (
          <div className="eg-form">
            <div className="eg-chips" role="radiogroup" aria-label="Who to alert">
              {[['owner', 'The lead’s owner'], ['manager', 'The manager']].map(([v, l]) => (
                <button key={v} type="button" role="radio" aria-checked={(step.notifyWho || 'manager') === v} className={`eg-chip ${(step.notifyWho || 'manager') === v ? 'on' : ''}`} onClick={() => set({ notifyWho: v })}>{l}</button>
              ))}
            </div>
            <input className="eg-input" value={step.title || ''} onChange={e => set({ title: e.target.value })} placeholder="e.g. {{name}} has had 3 messages — call them now" aria-label="Alert message" />
            <p className="sq-hint">Shows in the bell and as a phone notification. Unassigned leads alert the manager.</p>
          </div>
        )}

        {step.channel === 'task' && (
          <div className="eg-form">
            <input className="eg-input" value={step.title || ''} onChange={e => set({ title: e.target.value })} placeholder="e.g. Call {{name}}" aria-label="Task title" />
            <p className="sq-hint">Created for the lead's owner (or the manager if unassigned) with a reminder.</p>
          </div>
        )}
      </div>
    </li>
  );
};

// ─── Editor dialog ───────────────────────────────────────────────────────────
const Editor = ({ initial, templates, statuses, onClose, onSaved }) => {
  const { authFetch } = useAuth();
  const [s, setS] = useState(() => initial || {
    name: '', trigger: 'manual', trigger_sources: [], stop_on_reply: true, quiet_start: 21, quiet_end: 9, skip_weekends: false,
    steps: [blankStep('whatsapp', 0)],
  });
  const [sources, setSources] = useState((initial?.trigger_sources || []).join(', '));
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  const setStep = (i, step) => setS({ ...s, steps: s.steps.map((x, j) => (j === i ? step : x)) });
  const move = (i, d) => { const a = [...s.steps]; [a[i], a[i + d]] = [a[i + d], a[i]]; setS({ ...s, steps: a }); };
  const remove = (i) => setS({ ...s, steps: s.steps.filter((_, j) => j !== i) });
  const add = (channel) => setS({ ...s, steps: [...s.steps, blankStep(channel, 1440)] });
  const applyTemplate = (t) => setS({ ...s, name: s.name || t.name, trigger: t.trigger, steps: t.steps.map(x => ({ ...blankStep(x.channel, x.delayMinutes), ...x })) });

  const save = async () => {
    setBusy(true); setErr('');
    const body = {
      name: s.name, trigger: s.trigger, triggerSources: sources.split(',').map(x => x.trim()).filter(Boolean),
      stopOnReply: s.stop_on_reply, quietStart: Number(s.quiet_start), quietEnd: Number(s.quiet_end), skipWeekends: s.skip_weekends, steps: s.steps,
    };
    const r = await authFetch(`${API}/api/sequences${initial ? `/${initial.id}` : ''}`, { method: initial ? 'PATCH' : 'POST', body: JSON.stringify(body) });
    setBusy(false);
    if (!r.ok) return setErr(r.data?.message || 'Could not save.');
    onSaved(r.data);
  };

  return (
    <div className="eg-overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="eg-dialog sq-editor" role="dialog" aria-modal="true" aria-label="Sequence editor">
        <div className="sq-editor-head">
          <h3>{initial ? 'Edit sequence' : 'New sequence'}</h3>
          <button className="eg-btn ghost" onClick={onClose} aria-label="Close"><X size={16} /></button>
        </div>

        {!initial && (
          <div className="eg-chips" style={{ marginBottom: 12 }}>
            <span className="sq-hint">Start from:</span>
            {TEMPLATES.map(t => <button key={t.name} className="eg-chip" onClick={() => applyTemplate(t)}>{t.name}</button>)}
          </div>
        )}

        <div className="eg-form">
          <label className="eg-label">Name
            <input className="eg-input" value={s.name} onChange={e => setS({ ...s, name: e.target.value })} placeholder="e.g. New Meta lead follow-up" autoFocus />
          </label>
          <div className="eg-label">Who goes into this sequence?
            <div className="eg-chips">
              <button type="button" className={`eg-chip ${s.trigger === 'lead_created' ? 'on' : ''}`} onClick={() => setS({ ...s, trigger: 'lead_created' })}>Every new lead automatically</button>
              <button type="button" className={`eg-chip ${s.trigger === 'manual' ? 'on' : ''}`} onClick={() => setS({ ...s, trigger: 'manual' })}>Only leads I add</button>
            </div>
          </div>
          {s.trigger === 'lead_created' && (
            <label className="eg-label">Only from these sources (optional, comma-separated)
              <input className="eg-input" value={sources} onChange={e => setSources(e.target.value)} placeholder="e.g. Meta Ads, Website — leave empty for all" />
            </label>
          )}
        </div>

        <ol className="sq-steps">
          {s.steps.map((st, i) => (
            <StepCard key={st.id} step={st} index={i} count={s.steps.length} templates={templates} statuses={statuses}
              onChange={(x) => setStep(i, x)} onMove={(d) => move(i, d)} onRemove={() => remove(i)} />
          ))}
        </ol>
        <div className="eg-chips" style={{ margin: '4px 0 16px 22px' }}>
          <span className="sq-hint">Add step:</span>
          {Object.entries(CHANNEL).map(([k, v]) => <button key={k} className="eg-chip" onClick={() => add(k)}><Plus size={12} /> {v.label}</button>)}
        </div>

        <fieldset className="sq-rules">
          <legend>Rules</legend>
          <label><input type="checkbox" checked={s.stop_on_reply} onChange={e => setS({ ...s, stop_on_reply: e.target.checked })} /> Stop when the lead replies</label>
          <p className="sq-hint" style={{ margin: '2px 0 8px 24px' }}>Always stops when a lead is won, lost, or unsubscribes.</p>
          <div className="sq-quiet">
            Don't send between
            <select className="eg-input" value={s.quiet_start} onChange={e => setS({ ...s, quiet_start: Number(e.target.value) })} aria-label="Quiet from">{hours.map(h => <option key={h.h} value={h.h}>{h.label}</option>)}</select>
            and
            <select className="eg-input" value={s.quiet_end} onChange={e => setS({ ...s, quiet_end: Number(e.target.value) })} aria-label="Quiet until">{hours.map(h => <option key={h.h} value={h.h}>{h.label}</option>)}</select>
            <span className="sq-hint">(your company timezone)</span>
          </div>
          <label><input type="checkbox" checked={s.skip_weekends} onChange={e => setS({ ...s, skip_weekends: e.target.checked })} /> Don't send on weekends</label>
        </fieldset>

        {err && <p role="alert" style={{ color: 'var(--app-red)' }}>{err}</p>}
        <div className="eg-dialog-foot">
          <button className="eg-btn" onClick={onClose}>Cancel</button>
          <button className="eg-btn primary" onClick={save} disabled={busy}>{busy ? 'Saving…' : 'Save sequence'}</button>
        </div>
      </div>
    </div>
  );
};

// ─── Enroll dialog with cost preview ─────────────────────────────────────────
const EnrollDialog = ({ seq, onClose, onDone }) => {
  const { authFetch } = useAuth();
  const [filter, setFilter] = useState({ source: '', status: 'New', createdFrom: '' });
  const [preview, setPreview] = useState(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let alive = true;
    const t = setTimeout(() => {
      authFetch(`${API}/api/sequences/${seq.id}/enroll`, { method: 'POST', body: JSON.stringify({ filter: clean(filter), preview: true }) })
        .then(r => { if (alive) { setPreview(r.ok ? r.data : null); setErr(r.ok ? '' : r.data?.message); } });
    }, 300);
    return () => { alive = false; clearTimeout(t); };
  }, [filter, seq.id, authFetch]);

  const enroll = async () => {
    setBusy(true); setErr('');
    const r = await authFetch(`${API}/api/sequences/${seq.id}/enroll`, { method: 'POST', body: JSON.stringify({ filter: clean(filter) }) });
    setBusy(false);
    if (!r.ok) return setErr(r.data?.message || 'Could not add leads.');
    onDone(r.data.message);
  };

  return (
    <div className="eg-overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="eg-dialog" role="dialog" aria-modal="true" aria-label="Add leads">
        <h3>Add leads to “{seq.name}”</h3>
        <p className="sub">Leads already in this sequence, won or lost are skipped automatically.</p>
        <div className="eg-form">
          <div className="eg-form-row">
            <label className="eg-label">Status
              <input className="eg-input" value={filter.status} onChange={e => setFilter({ ...filter, status: e.target.value })} placeholder="Any" />
            </label>
            <label className="eg-label">Source
              <input className="eg-input" value={filter.source} onChange={e => setFilter({ ...filter, source: e.target.value })} placeholder="Any (e.g. Meta Ads)" />
            </label>
          </div>
          <label className="eg-label">Created on or after
            <input type="date" className="eg-input" value={filter.createdFrom} onChange={e => setFilter({ ...filter, createdFrom: e.target.value })} />
          </label>
        </div>
        <div className="sq-estimate" aria-live="polite">
          {!preview ? 'Counting…' : (
            <>
              <div><strong>{preview.leads}</strong> leads match · {preview.withPhone} with phone · {preview.withEmail} with email</div>
              {preview.whatsapp.perStep.length > 0 && (
                <div>Estimated WhatsApp cost: <strong>${preview.whatsapp.total.toFixed(2)}</strong>
                  <span className="sq-hint"> ({preview.whatsapp.perStep.length} template step{preview.whatsapp.perStep.length === 1 ? '' : 's'}, approximate, billed by Meta)</span></div>
              )}
            </>
          )}
        </div>
        {err && <p role="alert" style={{ color: 'var(--app-red)' }}>{err}</p>}
        <div className="eg-dialog-foot">
          <button className="eg-btn" onClick={onClose}>Cancel</button>
          <button className="eg-btn primary" onClick={enroll} disabled={busy || !preview?.leads}>{busy ? 'Adding…' : `Add ${preview?.leads ?? ''} leads`}</button>
        </div>
      </div>
    </div>
  );
};
const clean = (f) => Object.fromEntries(Object.entries(f).filter(([, v]) => v));

// ─── Enrollments drawer ──────────────────────────────────────────────────────
const Enrollments = ({ seq, onClose }) => {
  const { authFetch } = useAuth();
  const [rows, setRows] = useState(null);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    let alive = true;
    authFetch(`${API}/api/sequences/${seq.id}/enrollments`).then(r => { if (alive && r.ok) setRows(r.data); });
    return () => { alive = false; };
  }, [authFetch, seq.id, tick]);
  const stop = async (id) => { await authFetch(`${API}/api/enrollments/${id}/stop`, { method: 'POST' }); setTick(t => t + 1); };

  return (
    <div className="eg-overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="eg-dialog sq-editor" role="dialog" aria-modal="true" aria-label="People in sequence">
        <div className="sq-editor-head"><h3>People in “{seq.name}”</h3><button className="eg-btn ghost" onClick={onClose} aria-label="Close"><X size={16} /></button></div>
        {!rows ? <p>Loading…</p> : rows.length === 0 ? <p className="eg-empty">Nobody yet.</p> : (
          <div className="roi-table-wrap">
            <table className="sq-table">
              <thead><tr><th>Lead</th><th>Progress</th><th>Status</th><th>Next send</th><th /></tr></thead>
              <tbody>{rows.map(r => (
                <tr key={r.id}>
                  <td>{r.leads?.name}<div className="sq-hint">{r.leads?.phone || r.leads?.email}</div></td>
                  <td>Step {Math.min(r.current_step + 1, seq.steps.length)} of {seq.steps.length}</td>
                  <td>{r.status === 'active' ? 'Running' : r.status === 'completed' ? 'Finished' : REASONS[r.stop_reason] || 'Stopped'}
                    {r.last_error && <div className="sq-hint" style={{ color: 'var(--app-amber)' }}>{r.last_error}</div>}</td>
                  <td>{r.status === 'active' ? new Date(r.next_run_at).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }) : '—'}</td>
                  <td>{r.status === 'active' && <button className="eg-btn" onClick={() => stop(r.id)}>Stop</button>}</td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};

// ─── Page ────────────────────────────────────────────────────────────────────
const Sequences = () => {
  const { authFetch } = useAuth();
  const [list, setList] = useState(null);
  const [templates, setTemplates] = useState([]);
  const [editing, setEditing] = useState(null);   // null | 'new' | sequence
  const [enrolling, setEnrolling] = useState(null);
  const [viewing, setViewing] = useState(null);
  const [notice, setNotice] = useState('');
  const [tick, setTick] = useState(0);

  const [statuses, setStatuses] = useState(['New', 'Contacted', 'In Progress', 'Closed', 'Lost']);
  const fetchAll = useCallback(() => Promise.all([authFetch(`${API}/api/sequences`), authFetch(`${API}/api/whatsapp/templates`), authFetch(`${API}/api/settings/funnel`)]), [authFetch]);
  useEffect(() => {
    let alive = true;
    fetchAll().then(([a, b, c]) => {
      if (!alive) return;
      if (c?.ok && c.data.statuses?.length) setStatuses(c.data.statuses);
      if (a.ok) setList(a.data); else setNotice(a.data?.message || 'Could not load sequences.');
      if (b.ok) setTemplates(b.data || []);
    });
    return () => { alive = false; };
  }, [fetchAll, tick]);
  const reload = (msg) => { if (msg) setNotice(msg); setTick(t => t + 1); };

  const toggle = async (s) => {
    const r = await authFetch(`${API}/api/sequences/${s.id}`, { method: 'PATCH', body: JSON.stringify({ isActive: !s.is_active }) });
    reload(r.ok ? (s.is_active ? `Paused “${s.name}”. Nobody new is messaged until you resume.` : `“${s.name}” is live.`) : r.data?.message);
  };
  const del = async (s) => {
    if (!window.confirm(`Delete “${s.name}”? Everyone currently in it will stop receiving messages.`)) return;
    await authFetch(`${API}/api/sequences/${s.id}`, { method: 'DELETE' });
    reload('Sequence deleted.');
  };

  return (
    <div className="eg-page">
      <div className="eg-head">
        <div>
          <h1><Repeat size={22} style={{ verticalAlign: '-3px' }} /> Sequences</h1>
          <p>Automatic follow-ups over WhatsApp, email and tasks. They stop as soon as a lead replies.</p>
        </div>
        <button className="eg-btn primary" onClick={() => setEditing('new')}><Plus size={14} /> New sequence</button>
      </div>
      {notice && <p role="status" className="roi-notice" style={{ background: 'var(--app-accent2)', padding: '10px 14px', borderRadius: 10 }}>{notice}</p>}

      {!list ? <PageSkeleton variant="list" rows={3} /> : list.length === 0 ? (
        <div className="eg-card eg-empty">
          <p><strong>No sequences yet.</strong></p>
          <p>Leads that get several touches convert far better than leads contacted once. Start with “New lead welcome”.</p>
          <button className="eg-btn primary" onClick={() => setEditing('new')}>Create your first sequence</button>
        </div>
      ) : (
        <div className="sq-grid">
          {list.map(s => (
            <article key={s.id} className="eg-card sq-item">
              <div className="sq-item-head">
                <h2 style={{ margin: 0 }}>{s.name}</h2>
                <span className={`sq-status ${s.is_active ? 'on' : ''}`}>{s.is_active ? <><span className="sq-live-dot" /> Live</> : <><Pause size={12} /> Paused</>}</span>
                <span className="sq-head-actions">
                  <button className="eg-btn ghost" onClick={() => setEditing(s)} aria-label={`Edit ${s.name}`} title="Edit"><Pencil size={14} /></button>
                  <button className="eg-btn ghost" onClick={() => del(s)} aria-label={`Delete ${s.name}`} title="Delete"><Trash2 size={14} /></button>
                </span>
              </div>
              <p className="sq-hint">{s.trigger === 'lead_created' ? `Every new lead${s.trigger_sources?.length ? ` from ${s.trigger_sources.join(', ')}` : ''}` : 'Leads you add'} · {s.steps.length} step{s.steps.length === 1 ? '' : 's'}</p>
              <ol className="sq-mini">
                {s.steps.map((st, i) => { const I = CHANNEL[st.channel]?.icon || CheckSquare; return (
                  <li key={st.id || i}><span className="sq-hint">{waitText(st.delayMinutes)}</span> <I size={12} /> {st.channel === 'email' ? st.subject : st.channel === 'task' || st.channel === 'notify' ? st.title : st.channel === 'status' ? `Move to ${st.status}` : st.templateName || 'Free text'}</li>
                ); })}
              </ol>
              <div className="sq-stats">
                <div><strong>{s.stats.active}</strong><span>running</span></div>
                <div><strong>{s.stats.replied}</strong><span>replied</span></div>
                <div><strong>{s.stats.won}</strong><span>won</span></div>
                <div><strong>{s.stats.completed}</strong><span>finished</span></div>
              </div>
              <div className="eg-actions">
                <button className="eg-btn" onClick={() => toggle(s)}>{s.is_active ? <><Pause size={14} /> Pause</> : <><Play size={14} /> Turn on</>}</button>
                <button className="eg-btn" onClick={() => setEnrolling(s)} disabled={!s.is_active} title={s.is_active ? '' : 'Turn on first'}><Users size={14} /> Add leads</button>
                <button className="eg-btn" onClick={() => setViewing(s)}>People</button>
              </div>
            </article>
          ))}
        </div>
      )}

      {editing && <Editor initial={editing === 'new' ? null : editing} templates={templates} statuses={statuses} onClose={() => setEditing(null)}
        onSaved={(s) => { setEditing(null); reload(editing === 'new' ? `Saved “${s.name}”. Turn it on when you're ready.` : 'Sequence updated.'); }} />}
      {enrolling && <EnrollDialog seq={enrolling} onClose={() => setEnrolling(null)} onDone={(m) => { setEnrolling(null); reload(m); }} />}
      {viewing && <Enrollments seq={viewing} onClose={() => setViewing(null)} />}
    </div>
  );
};

export default Sequences;
