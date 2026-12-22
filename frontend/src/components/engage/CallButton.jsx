import React, { useState, useEffect } from 'react';
import { Phone, CheckCircle2, Flame, RotateCw, PhoneMissed, Hourglass, ThumbsDown, XCircle, BellRing } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { API } from './utils';
import './engage.css';

const OUTCOMES = [
  { id: 'connected', label: 'Spoke to them', icon: CheckCircle2, follow: 24 },
  { id: 'interested', label: 'Interested', icon: Flame, follow: 24 },
  { id: 'call_back', label: 'Call back later', icon: RotateCw, follow: 24 },
  { id: 'no_answer', label: 'No answer', icon: PhoneMissed, follow: 2 },
  { id: 'busy', label: 'Busy', icon: Hourglass, follow: 1 },
  { id: 'not_interested', label: 'Not interested', icon: ThumbsDown, follow: 0 },
  { id: 'wrong_number', label: 'Wrong number', icon: XCircle, follow: 0 },
];
const FOLLOW = [{ h: 0, l: 'None' }, { h: 1, l: '1 hour' }, { h: 2, l: '2 hours' }, { h: 24, l: 'Tomorrow' }, { h: 72, l: '3 days' }, { h: 168, l: 'Next week' }];

const OutcomeDialog = ({ lead, call, onClose, onDone }) => {
  const { authFetch } = useAuth();
  const [outcome, setOutcome] = useState(null);
  const [notes, setNotes] = useState('');
  const [hours, setHours] = useState(24);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [started] = useState(() => Date.now());

  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const pick = (o) => { setOutcome(o.id); setHours(o.follow); };
  const save = async () => {
    setBusy(true); setErr('');
    const r = await authFetch(`${API}/api/calls/${call.callId}/outcome`, {
      method: 'POST',
      body: JSON.stringify({ outcome, notes, followUpInHours: hours, durationSeconds: call.mode === 'manual' ? Math.round((Date.now() - started) / 1000) : undefined }),
    });
    setBusy(false);
    if (!r.ok) return setErr(r.data?.message || 'Could not save.');
    onDone?.(r.data);
  };

  return (
    <div className="eg-overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="eg-dialog" role="dialog" aria-modal="true" aria-labelledby="call-title">
        <h3 id="call-title">Call with {lead.name}</h3>
        <p className="sub">
          {call.mode === 'exotel' ? <><BellRing size={14} className="eg-ico" /> Your phone is ringing — pick up to be connected. </> : <>Dialing <a href={`tel:${call.dial}`}>{call.dial}</a>. </>}
          When you hang up, tell us how it went.
          {call.hint && <><br /><em>{call.hint}</em></>}
        </p>
        <div className="eg-form">
          <div className="eg-chips" role="radiogroup" aria-label="Call outcome">
            {OUTCOMES.map(o => (
              <button key={o.id} type="button" role="radio" aria-checked={outcome === o.id} className={`eg-chip ${outcome === o.id ? 'on' : ''}`} onClick={() => pick(o)}><o.icon size={14} /> {o.label}</button>
            ))}
          </div>
          <textarea className="eg-input" rows={2} value={notes} onChange={e => setNotes(e.target.value)} placeholder="Notes (optional): budget, timeline, objections…" aria-label="Call notes" />
          {outcome && (
            <div className="eg-label">Follow-up
              <div className="eg-chips">{FOLLOW.map(f => <button key={f.h} type="button" className={`eg-chip ${hours === f.h ? 'on' : ''}`} onClick={() => setHours(f.h)}>{f.l}</button>)}</div>
            </div>
          )}
        </div>
        {err && <p role="alert" style={{ color: 'var(--app-red)' }}>{err}</p>}
        <div className="eg-dialog-foot">
          <button className="eg-btn" onClick={onClose}>Log later</button>
          <button className="eg-btn primary" onClick={save} disabled={!outcome || busy}>{busy ? 'Saving…' : 'Save'}</button>
        </div>
      </div>
    </div>
  );
};

// Drop-in call button. Uses the company line (Exotel) when set up, else the phone's dialer.
const CallButton = ({ lead, onLogged, className = 'eg-btn', label = 'Call' }) => {
  const { authFetch } = useAuth();
  const [call, setCall] = useState(null);
  const [err, setErr] = useState('');

  if (!lead?.phone) return null;

  const start = async (e) => {
    e?.stopPropagation?.();
    setErr('');
    const r = await authFetch(`${API}/api/leads/${lead.id || lead._id}/call`, { method: 'POST', body: JSON.stringify({}) });
    if (!r.ok) { setErr(r.data?.message || 'Could not start the call.'); return; }
    setCall(r.data);
    if (r.data.mode === 'manual') window.location.href = `tel:${String(r.data.dial).replace(/[^\d+]/g, '')}`;
  };

  return (
    <>
      <button className={className} onClick={start} title={`Call ${lead.phone}`}><Phone size={14} /> {label}</button>
      {err && <span role="alert" className="eg-task-meta late">{err}</span>}
      {call && (
        <div onClick={e => e.stopPropagation()}>
          <OutcomeDialog lead={{ ...lead, id: lead.id || lead._id }} call={call} onClose={() => setCall(null)} onDone={(d) => { setCall(null); onLogged?.(d); }} />
        </div>
      )}
    </>
  );
};

export default CallButton;
