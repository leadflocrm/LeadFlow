import React, { useState, useEffect, useCallback } from 'react';
import { useAuth } from '../../context/AuthContext';
import { TaskForm, TaskList } from './shared';
import { API, useNow } from './utils';
import './engage.css';

// Tasks for one lead (used inside the lead detail panel).
const LeadTasks = ({ lead }) => {
  const { authFetch } = useAuth();
  const now = useNow(30000);
  const [open, setOpen] = useState([]);
  const [done, setDone] = useState([]);
  const [adding, setAdding] = useState(false);

  const fetchTasks = useCallback(() => Promise.all([
    authFetch(`${API}/api/tasks?leadId=${lead.id}&status=open`),
    authFetch(`${API}/api/tasks?leadId=${lead.id}&status=done`),
  ]), [authFetch, lead.id]);
  const apply = useCallback(([a, b]) => {
    if (a.ok) setOpen(a.data);
    if (b.ok) setDone(b.data.slice(0, 10));
  }, []);
  const load = () => fetchTasks().then(apply);

  useEffect(() => {
    let alive = true;
    fetchTasks().then(r => { if (alive) apply(r); });
    return () => { alive = false; };
  }, [fetchTasks, apply]);

  return (
    <div style={{ padding: '4px 0' }}>
      {adding ? (
        <div className="eg-card" style={{ marginBottom: 12 }}>
          <TaskForm lead={lead} onCancel={() => setAdding(false)} onCreated={() => { setAdding(false); load(); }} />
        </div>
      ) : (
        <button className="eg-btn primary" onClick={() => setAdding(true)} style={{ marginBottom: 8 }}>+ Add task</button>
      )}
      {open.length === 0 && !adding && <p className="eg-empty">No open tasks for this lead.</p>}
      <TaskList tasks={open} now={now} onChanged={load} showLead={false} />
      {done.length > 0 && <div className="eg-section-label">Completed</div>}
      <TaskList tasks={done} now={now} onChanged={load} showLead={false} />
    </div>
  );
};

export default LeadTasks;
