import React, { useEffect, useRef, useState } from 'react';
import { useAuth } from '../../../context/AuthContext';
import { useToast } from '../../../context/ToastContext';
import { API, VARIABLES, ACTIVE } from './campaignUtils';

// Insert a variable at the cursor of the referenced textarea/input.
export const VariableChips = ({ targetRef, value, onChange }) => (
  <div className="cw-chips">
    {VARIABLES.map(v => (
      <button key={v.key} type="button" className="cw-chip" title={v.key}
        onClick={() => {
          const el = targetRef?.current;
          const at = el ? el.selectionStart ?? value.length : value.length;
          const next = value.slice(0, at) + v.key + value.slice(el ? el.selectionEnd ?? at : at);
          onChange(next);
          requestAnimationFrame(() => { if (el) { el.focus(); el.selectionStart = el.selectionEnd = at + v.key.length; } });
        }}>
        + {v.label}
      </button>
    ))}
  </div>
);

const LEAD_STATUSES = ['New', 'Contacted', 'In Progress', 'Closed', 'Lost'];

// Who in the campaign receives the send. Counts the reachable leads live.
export const AudienceFilter = ({ campaignId, channel, filter, setFilter, team = [], onCount }) => {
  const { authFetch } = useAuth();
  const [count, setCount] = useState(null);
  const statuses = filter.statuses || [];
  const key = JSON.stringify(filter);

  useEffect(() => {
    let alive = true;
    setCount(null);
    const t = setTimeout(async () => {
      const r = await authFetch(`${API}/api/campaigns/${campaignId}/audience`, { method: 'POST', body: JSON.stringify({ channel, filter }) });
      if (alive && r.ok) { setCount(r.data.count); onCount?.(r.data.count); }
    }, 250);
    return () => { alive = false; clearTimeout(t); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [campaignId, channel, key]);

  const toggle = (s) => setFilter({ ...filter, statuses: statuses.includes(s) ? statuses.filter(x => x !== s) : [...statuses, s] });

  return (
    <div className="cw-field">
      <span>Who gets it</span>
      <div className="cw-chips">
        <button type="button" className={`cw-chip ${statuses.length === 0 ? 'on' : ''}`} onClick={() => setFilter({ ...filter, statuses: [] })}>All stages</button>
        {LEAD_STATUSES.map(s => (
          <button key={s} type="button" className={`cw-chip ${statuses.includes(s) ? 'on' : ''}`} onClick={() => toggle(s)}>{s}</button>
        ))}
      </div>
      {team.length > 0 && (
        <select className="cw-select" style={{ maxWidth: 280 }} value={filter.assigned || 'any'} onChange={e => setFilter({ ...filter, assigned: e.target.value })}>
          <option value="any">Anyone's leads</option>
          <option value="unassigned">Unassigned leads only</option>
          {team.map(u => <option key={u.id} value={u.id}>{u.name}'s leads</option>)}
        </select>
      )}
      <span className="cw-hint">
        {count === null ? 'Counting…' : <><strong style={{ color: 'var(--app-heading)' }}>{count.toLocaleString()}</strong> lead{count === 1 ? '' : 's'} can be reached{channel === 'email' ? ' (have an email and did not unsubscribe)' : ' (valid phone, not opted out)'}.</>}
      </span>
    </div>
  );
};

const CHANNEL_LABEL = { email: 'Email', whatsapp_api: 'WhatsApp API', whatsapp_manual: 'WhatsApp (own app)', sms_manual: 'SMS (own phone)' };
const fmt = (d) => (d ? new Date(d).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '');

const rate = (s) => {
  if (!s.started_at || !s.sent) return null;
  const end = s.finished_at ? new Date(s.finished_at) : new Date();
  const min = (end - new Date(s.started_at)) / 60000;
  return min > 0.05 ? Math.round(s.sent / min) : null;
};

// Who a send failed for and why, loaded when asked.
const Failures = ({ sendId }) => {
  const { authFetch } = useAuth();
  const [rows, setRows] = useState(null);
  const [err, setErr] = useState(null);
  useEffect(() => {
    authFetch(`${API}/api/campaign-sends/${sendId}/failures`).then(r => (r.ok ? setRows(r.data) : setErr(r.data?.message || 'Could not load the failures.')));
  }, [authFetch, sendId]);
  if (err) return <div className="cw-send-err">{err}</div>;
  if (!rows) return <div className="cw-send-meta">Loading…</div>;
  if (!rows.length) return <div className="cw-send-meta">No failures left: every lead was reached on a later try.</div>;
  return (
    <div className="cw-failures">
      {rows.map(r => (
        <div key={r.leadId} className="cw-failure">
          <span><b>{r.name}</b>{r.contact ? ` · ${r.contact}` : ''}</span>
          <em>{r.error}</em>
        </div>
      ))}
    </div>
  );
};

export const SendRow = ({ send, onAction, onContinue, isAdmin, children }) => {
  const [showFailures, setShowFailures] = useState(false);
  const done = send.sent + send.failed + send.skipped;
  const pct = (n) => `${send.total ? (n / send.total) * 100 : 0}%`;
  const perMin = rate(send);
  return (
    <div className="cw-send">
      <div className="cw-send-top">
        <span className={`cw-pill ${send.status}`}>{send.status === 'open' ? 'in progress' : send.status}</span>
        <span className="cw-send-title" title={send.subject || send.content}>{send.subject || send.content || CHANNEL_LABEL[send.channel]}</span>
        <span className="cw-send-meta">{CHANNEL_LABEL[send.channel]} · {fmt(send.created_at)}</span>
        {send.status === 'open' && onContinue && <button className="cw-btn cw-btn-primary" onClick={() => onContinue(send)}>Continue sending</button>}
        {isAdmin && send.status === 'open' && <button className="cw-btn" onClick={() => onAction('cancel', send)}>Close queue</button>}
        {isAdmin && ACTIVE.includes(send.status) && <button className="cw-btn" onClick={() => onAction('cancel', send)}>Stop</button>}
        {isAdmin && ['interrupted', 'failed', 'cancelled'].includes(send.status) && ['email', 'whatsapp_api'].includes(send.channel)
          && done < send.total && <button className="cw-btn" onClick={() => onAction('resume', send)}>Resume</button>}
        {isAdmin && send.status === 'done' && send.failed > 0 && ['email', 'whatsapp_api'].includes(send.channel)
          && <button className="cw-btn" onClick={() => onAction('resume', send)}>Retry {send.failed} failed</button>}
      </div>
      <div className="cw-bar">
        <i className="ok" style={{ width: pct(send.sent) }} />
        <i className="bad" style={{ width: pct(send.failed) }} />
        <i className="skip" style={{ width: pct(send.skipped) }} />
      </div>
      <div className="cw-send-meta">
        {send.sent.toLocaleString()} sent{send.failed ? ` · ${send.failed.toLocaleString()} failed` : ''}{send.skipped ? ` · ${send.skipped} skipped` : ''} of {send.total.toLocaleString()}
        {perMin && ACTIVE.includes(send.status) ? ` · ~${perMin}/min` : ''}
        {perMin && send.status === 'done' ? ` · averaged ${perMin}/min` : ''}
      </div>
      {send.last_error && <div className="cw-send-err">{send.status === 'done' && send.failed ? 'Last error: ' : ''}{send.last_error}</div>}
      {send.failed > 0 && ['email', 'whatsapp_api'].includes(send.channel) && (
        <button className="cw-link" onClick={() => setShowFailures(v => !v)}>
          {showFailures ? 'Hide who failed' : `Who failed (${send.failed.toLocaleString()}) and why`}
        </button>
      )}
      {showFailures && <Failures sendId={send.id} />}
      {children}
    </div>
  );
};

export const SendHistory = ({ sends, reload, isAdmin, empty = 'Nothing sent yet.', onContinue }) => {
  const { authFetch } = useAuth();
  const toast = useToast();
  const act = async (kind, send) => {
    const question = send.status === 'open'
      ? 'Close this queue? Leads not messaged yet stay unmessaged. You can start a new queue any time.'
      : 'Stop this send? Messages already sent stay sent. You can resume it later.';
    if (kind === 'cancel' && !window.confirm(question)) return;
    const r = await authFetch(`${API}/api/campaign-sends/${send.id}/${kind}`, { method: 'POST' });
    if (r.ok) toast.success(r.data.message); else toast.error(r.data?.message || 'Failed');
    reload();
  };
  if (!sends.length) return <div className="cw-empty">{empty}</div>;
  return <div className="cw-sends">{sends.map(s => <SendRow key={s.id} send={s} isAdmin={isAdmin} onAction={act} onContinue={onContinue} />)}</div>;
};

// ─── Hand-sent queue (WhatsApp / SMS without an API) ─────────────────────────
// Each lead opens prefilled in the person's own app; they press send, then "Sent → next".
export const ManualQueue = ({ send, channel, onClosed, onBack }) => {
  const { authFetch, isAdmin } = useAuth();
  const toast = useToast();
  const [items, setItems] = useState([]);
  const [counts, setCounts] = useState(null);
  const [mine, setMine] = useState(!isAdmin);
  const [opened, setOpened] = useState(false);
  const [busy, setBusy] = useState(false);
  const [sessionCount, setSessionCount] = useState(0);
  const startedAt = useRef(Date.now());

  const [tick, setTick] = useState(0);
  const load = () => setTick(n => n + 1);
  useEffect(() => {
    let alive = true;
    authFetch(`${API}/api/campaign-sends/${send.id}/queue?limit=200${mine ? '&mine=1' : ''}`).then(r => {
      if (!alive) return;
      if (r.ok) { setItems(r.data.items); setCounts(r.data.counts); }
      else toast.error(r.data?.message || 'Could not load the queue');
    });
    return () => { alive = false; };
    // toast is a new object every render; leaving it out keeps the queue from reloading.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authFetch, send.id, mine, tick]);

  const current = items[0];
  const open = () => { if (!current) return; window.open(current.link, '_blank', 'noopener'); setOpened(true); };
  const markSent = async () => {
    if (!current || busy) return;
    setBusy(true);
    const r = await authFetch(`${API}/api/campaign-sends/${send.id}/mark`, { method: 'POST', body: JSON.stringify({ leadId: current.leadId }) });
    setBusy(false);
    if (!r.ok) { toast.error(r.data?.message || 'Could not record it'); return; }
    setSessionCount(n => n + 1);
    setOpened(false);
    setCounts(c => c && { ...c, done: c.done + 1, remaining: c.remaining - 1 });
    setItems(list => {
      const rest = list.slice(1);
      if (rest.length === 0) setTimeout(load, 0);
      return rest;
    });
  };
  const skip = () => { setOpened(false); setItems(list => (list.length > 1 ? [...list.slice(1), list[0]] : list)); };
  const copy = async () => { try { await navigator.clipboard.writeText(current.text); toast.success('Message copied'); } catch { /* clipboard blocked */ } };
  const close = async () => {
    if (!window.confirm('Close this queue? Leads not messaged yet will stay unmessaged.')) return;
    const r = await authFetch(`${API}/api/campaign-sends/${send.id}/cancel`, { method: 'POST' });
    if (r.ok) { toast.success('Queue closed.'); onClosed?.(); } else toast.error(r.data?.message || 'Could not close the queue.');
  };

  // Keyboard: Enter opens the chat, then Enter again records it and moves on.
  useEffect(() => {
    const onKey = (e) => {
      if (e.target.closest('input, textarea, select')) return;
      if (e.key === 'Escape') { onBack?.(); return; }
      // A focused button already handles Enter itself; acting here too would do it twice.
      if (e.key === 'Enter' && !e.target.closest('button')) { e.preventDefault(); if (opened) markSent(); else open(); }
      if (e.key.toLowerCase() === 's') skip();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const mins = (Date.now() - startedAt.current) / 60000;
  const pace = sessionCount >= 3 && mins > 0.5 ? Math.round(sessionCount / mins) : null;
  const appName = channel === 'sms' ? 'Messages' : 'WhatsApp';

  return (
    <div className="cw-card">
      <div className="cw-card-head">
        <div>
          <h3 className="cw-card-title">Sending queue</h3>
          <p className="cw-card-sub">
            {counts ? `${counts.done.toLocaleString()} of ${counts.total.toLocaleString()} sent · ${counts.remaining.toLocaleString()} left` : 'Loading…'}
            {pace ? ` · your pace ~${pace}/min` : ''}
          </p>
        </div>
        <div className="cw-row">
          {isAdmin && (
            <label className="cw-hint" style={{ display: 'flex', gap: 6, alignItems: 'center', cursor: 'pointer' }}>
              <input type="checkbox" checked={mine} onChange={e => setMine(e.target.checked)} /> Only leads assigned to me
            </label>
          )}
          {onBack && <button className="cw-btn cw-back" onClick={onBack} title="Leave the queue open and come back later (Esc)">← Back</button>}
          {isAdmin && <button className="cw-btn" onClick={close}>Close queue</button>}
        </div>
      </div>
      {counts && <div className="cw-bar" style={{ marginBottom: 14 }}><i className="ok" style={{ width: `${counts.total ? (counts.done / counts.total) * 100 : 0}%` }} /></div>}

      {!current ? (
        <div className="cw-empty">{counts ? (mine ? 'No leads left for you in this queue.' : 'Everyone in this queue has been messaged.') : 'Loading…'}</div>
      ) : (
        <div className="cw-queue-card">
          <div className="cw-queue-who">
            <span className="cw-queue-name">{current.name || 'Unnamed lead'}</span>
            <span className="cw-queue-phone">{current.phone}</span>
            {current.assignedTo && <span className="cw-pill">{current.assignedTo}</span>}
          </div>
          <div className={`cw-preview ${channel === 'sms' ? 'sms' : 'wa'}`}>{current.text}</div>
          <div className="cw-row">
            {!opened ? (
              <button className={`cw-btn cw-btn-lg ${channel === 'sms' ? 'cw-btn-primary' : 'cw-btn-wa'}`} onClick={open}>
                Open in {appName} <span className="cw-kbd">Enter</span>
              </button>
            ) : (
              <button className="cw-btn cw-btn-lg cw-btn-primary" onClick={markSent} disabled={busy}>
                Sent → next lead <span className="cw-kbd">Enter</span>
              </button>
            )}
            {opened && <button className="cw-btn" onClick={open}>Open again</button>}
            <button className="cw-btn" onClick={skip}>Skip for now <span className="cw-kbd">S</span></button>
            <button className="cw-btn" onClick={copy}>Copy message</button>
          </div>
          {items.length > 1 && (
            <div className="cw-queue-next">
              <strong style={{ color: 'var(--app-muted)' }}>Up next</strong>
              {items.slice(1, 4).map(i => <span key={i.leadId}>{i.name} · {i.phone}</span>)}
            </div>
          )}
        </div>
      )}
      <p className="cw-hint" style={{ marginTop: 12 }}>
        {channel === 'sms'
          ? 'On a phone this opens the Messages app with the text filled in. On a computer it only works if the computer can send texts (e.g. Phone Link on Windows, Messages on Mac).'
          : 'On a computer this opens WhatsApp Web or the WhatsApp desktop app; on a phone it opens WhatsApp. The message is filled in: press send there, then come back and press Enter.'}
      </p>
    </div>
  );
};
