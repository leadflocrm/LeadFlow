import React, { useState, useEffect } from 'react';
import { Phone } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { API } from '../engage/utils';
import '../engage/engage.css';

const LABEL = {
  connected: 'Spoke to them', interested: 'Interested', call_back: 'Call back later', not_interested: 'Not interested',
  no_answer: 'No answer', busy: 'Busy', wrong_number: 'Wrong number',
};
const dur = (s) => (s == null ? '' : s < 60 ? `${s}s` : `${Math.floor(s / 60)}m ${s % 60}s`);

// Call history for a lead, with recordings when the company line recorded them.
const LeadCalls = ({ leadId, refreshKey }) => {
  const { authFetch } = useAuth();
  const [calls, setCalls] = useState([]);
  useEffect(() => {
    let alive = true;
    authFetch(`${API}/api/leads/${leadId}/calls`).then(r => { if (alive && r.ok) setCalls(r.data); });
    return () => { alive = false; };
  }, [authFetch, leadId, refreshKey]);

  if (!calls.length) return null;
  return (
    <div style={{ marginBottom: 16 }}>
      <div className="eg-section-label">Calls</div>
      {calls.map(c => (
        <div key={c.id} className="eg-task">
          <div className="eg-task-body">
            <div className="eg-task-title"><Phone size={14} className="eg-ico" /> {c.outcome ? LABEL[c.outcome] : c.status === 'initiated' || c.status === 'ringing' ? 'In progress / not logged' : c.status.replace('_', ' ')}</div>
            <div className="eg-task-meta">
              {new Date(c.started_at).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}
              {c.users?.name ? ` · ${c.users.name}` : ''}{c.duration_seconds ? ` · ${dur(c.duration_seconds)}` : ''}
              {c.provider === 'exotel' ? ' · company line' : ''}
            </div>
            {c.notes && <div className="eg-task-meta">“{c.notes}”</div>}
            {c.recording_url && /^https:\/\//.test(c.recording_url) && (
              <audio controls preload="none" src={c.recording_url} style={{ width: '100%', marginTop: 6 }}>
                <a href={c.recording_url}>Recording</a>
              </audio>
            )}
          </div>
        </div>
      ))}
    </div>
  );
};

export default LeadCalls;
