import React, { useState, useEffect } from 'react';
import { useAuth } from '../../context/AuthContext';
import { API } from '../engage/utils';
import '../engage/engage.css';

const REASONS = { replied: 'replied', won: 'won', lost: 'lost', opted_out: 'opted out', manual: 'stopped manually', sequence_deleted: 'sequence deleted' };

// Sequences a lead is in, with stop + (for the manager) add-to-sequence.
const LeadSequences = ({ lead }) => {
  const { authFetch, isAdmin } = useAuth();
  const [rows, setRows] = useState([]);
  const [seqs, setSeqs] = useState([]);
  const [pick, setPick] = useState('');
  const [msg, setMsg] = useState('');
  const [tick, setTick] = useState(0);

  useEffect(() => {
    let alive = true;
    authFetch(`${API}/api/leads/${lead.id}/enrollments`).then(r => { if (alive && r.ok) setRows(r.data); });
    if (isAdmin) authFetch(`${API}/api/sequences`).then(r => { if (alive && r.ok) setSeqs(r.data.filter(s => s.is_active)); });
    return () => { alive = false; };
  }, [authFetch, lead.id, isAdmin, tick]);

  const stop = async (id) => { await authFetch(`${API}/api/enrollments/${id}/stop`, { method: 'POST' }); setTick(t => t + 1); };
  const add = async () => {
    const r = await authFetch(`${API}/api/sequences/${pick}/enroll`, { method: 'POST', body: JSON.stringify({ leadIds: [lead.id] }) });
    setMsg(r.data?.message || ''); setPick(''); setTick(t => t + 1);
  };

  return (
    <div style={{ marginTop: 16 }}>
      <div className="eg-section-label">Sequences</div>
      {lead.whatsapp_opt_out && <p className="eg-task-meta late">Opted out of WhatsApp</p>}
      {lead.email_opt_out && <p className="eg-task-meta late">Unsubscribed from email</p>}
      {rows.length === 0 && <p className="eg-task-meta">Not in any sequence.</p>}
      {rows.map(r => (
        <div key={r.id} className="eg-task">
          <div className="eg-task-body">
            <div className="eg-task-title">{r.sequences?.name}</div>
            <div className="eg-task-meta">
              {r.status === 'active'
                ? `Step ${r.current_step + 1} of ${r.sequences?.steps?.length} · next ${new Date(r.next_run_at).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}`
                : r.status === 'completed' ? 'Finished' : `Stopped — ${REASONS[r.stop_reason] || r.stop_reason}`}
            </div>
          </div>
          {r.status === 'active' && <button className="eg-btn" onClick={() => stop(r.id)}>Stop</button>}
        </div>
      ))}
      {isAdmin && seqs.length > 0 && (
        <div className="eg-keyrow" style={{ marginTop: 8 }}>
          <select className="eg-input" value={pick} onChange={e => setPick(e.target.value)} aria-label="Add to sequence">
            <option value="">Add to a sequence…</option>
            {seqs.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
          <button className="eg-btn primary" onClick={add} disabled={!pick}>Add</button>
        </div>
      )}
      {msg && <p className="eg-task-meta">{msg}</p>}
    </div>
  );
};

export default LeadSequences;
