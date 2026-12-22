import React, { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { MessageCircle, CheckCircle2, Plus, Flame, RefreshCw, AlertTriangle, Timer, PartyPopper } from 'lucide-react';
import CallButton from './CallButton';
import PageSkeleton from '../ui/PageSkeleton';
import MobileSetup from './MobileSetup';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { ContactedDialog, TaskForm, TaskList } from './shared';
import { API, useNow, deadline, timeAgo } from './utils';
import './engage.css';

// The employee's home screen: who to respond to right now, and what's due today.
const MyDay = () => {
  const { authFetch, user, isAdmin } = useAuth();
  const toast = useToast();
  const now = useNow(15000);
  const [data, setData] = useState(null);
  const [team, setTeam] = useState([]);
  const [contacting, setContacting] = useState(null);
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState('');

  const fetchToday = useCallback(() => authFetch(`${API}/api/today`), [authFetch]);
  const apply = useCallback((r) => {
    if (r.ok) { setData(r.data); setError(''); } else setError(r.data?.message || 'Could not load your day.');
  }, []);
  const load = () => fetchToday().then(apply);

  useEffect(() => {
    let alive = true;
    const run = () => fetchToday().then(r => { if (alive) apply(r); });
    run();
    const t = setInterval(run, 60000); // pick up new leads / reassignments
    return () => { alive = false; clearInterval(t); };
  }, [fetchToday, apply]);

  useEffect(() => {
    if (isAdmin) authFetch(`${API}/api/auth/users`).then(r => { if (r.ok) setTeam((r.data || []).filter(u => u.id !== user?.id && u.is_active)); });
  }, [isAdmin, authFetch, user?.id]);

  if (error) return <div className="eg-page"><p role="alert">{error}</p></div>;
  if (!data) return <PageSkeleton label="Loading your day" />;

  const { stats } = data;
  const hello = new Date(now).getHours() < 12 ? 'Good morning' : new Date(now).getHours() < 17 ? 'Good afternoon' : 'Good evening';
  const firstName = (user?.name || '').split(' ')[0];

  return (
    <div className="eg-page">
      <div className="eg-head">
        <div>
          <h1>{hello}{firstName ? `, ${firstName}` : ''}</h1>
          <p>
            {stats.waiting === 0 && data.overdue.length === 0
              ? 'You are all caught up. Nice work.'
              : `${stats.waiting} lead${stats.waiting === 1 ? '' : 's'} waiting for a reply · ${data.overdue.length + data.today.length} task${data.overdue.length + data.today.length === 1 ? '' : 's'} today`}
          </p>
        </div>
        <div className="eg-actions">
          <button className="eg-btn" onClick={load} title="Refresh"><RefreshCw size={14} /> Refresh</button>
          <button className="eg-btn primary" onClick={() => setAdding(true)}><Plus size={14} /> New task</button>
        </div>
      </div>

      <MobileSetup />

      <div className="eg-stats">
        <div className={`eg-stat ${stats.breached ? 'bad' : ''}`}><div className="k">Past response time</div><div className="v">{stats.breached}</div></div>
        <div className="eg-stat"><div className="k">Waiting for reply</div><div className="v">{stats.waiting}</div></div>
        <div className="eg-stat good"><div className="k">Responded today</div><div className="v">{stats.respondedToday}</div></div>
        <div className="eg-stat"><div className="k">Avg. response time</div><div className="v">{stats.avgResponseMinutes == null ? '—' : `${stats.avgResponseMinutes}m`}</div></div>
      </div>

      <div className="eg-grid">
        <section className="eg-card" aria-labelledby="respond-h">
          <h2 id="respond-h"><Flame size={16} color="var(--app-red)" /> Respond now <span className="eg-count">{data.respondNow.length}</span></h2>
          {data.respondNow.length === 0 && <p className="eg-empty"><PartyPopper size={16} className="eg-ico" /> No new leads are waiting. You're all caught up.</p>}
          {data.respondNow.map(l => {
            const d = deadline(l.sla_due_at, now);
            return (
              <div key={l.id} className={`eg-lead ${d.cls}`}>
                <div className="eg-lead-main">
                  <div className="eg-lead-name">{l.name}</div>
                  <div className="eg-lead-meta">
                    {l.source || 'Direct'} · arrived {timeAgo(l.created_at, now)}
                    {!l.assigned_to && ' · unassigned'}
                    {l.priority === 'high' && <> · <span className="eg-hot"><Flame size={12} /> high priority</span></>}
                  </div>
                  <div className={`eg-timer ${d.cls}`}>{d.cls === 'late' ? <AlertTriangle size={13} /> : <Timer size={13} />} {d.text}</div>
                </div>
                <div className="eg-actions">
                  <CallButton lead={l} onLogged={(r) => { toast?.success?.(r.task ? 'Call logged. Follow-up scheduled.' : 'Call logged.'); load(); }} />
                  <Link className="eg-btn" to={`/app/chat?lead=${l.id}`}><MessageCircle size={14} /> Message</Link>
                  <button className="eg-btn primary" onClick={() => setContacting(l)}><CheckCircle2 size={14} /> Done</button>
                </div>
              </div>
            );
          })}
        </section>

        <section className="eg-card" aria-labelledby="tasks-h">
          <h2 id="tasks-h">My tasks <span className="eg-count">{data.overdue.length + data.today.length + data.upcoming.length}</span></h2>
          {data.overdue.length + data.today.length + data.upcoming.length === 0 && (
            <p className="eg-empty">No tasks yet. Log a call and pick a follow-up time, or add a task.</p>
          )}
          {data.overdue.length > 0 && <div className="eg-section-label bad">Overdue</div>}
          <TaskList tasks={data.overdue} now={now} onChanged={load} />
          {data.today.length > 0 && <div className="eg-section-label">Today</div>}
          <TaskList tasks={data.today} now={now} onChanged={load} />
          {data.upcoming.length > 0 && <div className="eg-section-label">Next 7 days</div>}
          <TaskList tasks={data.upcoming} now={now} onChanged={load} />
        </section>
      </div>

      {contacting && (
        <ContactedDialog
          lead={contacting}
          onClose={() => setContacting(null)}
          onDone={(r) => { setContacting(null); toast?.success?.(r.task ? 'Logged. Follow-up scheduled.' : 'Logged.'); load(); }}
        />
      )}

      {adding && (
        <div className="eg-overlay" onMouseDown={(e) => e.target === e.currentTarget && setAdding(false)}>
          <div className="eg-dialog" role="dialog" aria-modal="true" aria-label="New task">
            <h3>New task</h3>
            <p className="sub">You'll get a reminder when it's due.</p>
            <TaskForm team={team} onCancel={() => setAdding(false)} onCreated={() => { setAdding(false); toast?.success?.('Task added.'); load(); }} />
          </div>
        </div>
      )}
    </div>
  );
};

export default MyDay;
