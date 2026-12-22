import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { Bell } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { supabase } from '../../supabaseClient';
import { API, timeAgo } from '../engage/utils';
import '../engage/engage.css';
import { asArray } from '../../utils/asArray';

const URGENT = ['sla_breach', 'sla_escalation'];

// Live notification bell: Supabase Realtime push, with a slow poll as a safety net.
const NotificationBell = () => {
  const { authFetch, user } = useAuth();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState([]);
  const [unread, setUnread] = useState(0);
  const wrapRef = useRef(null);

  const load = useCallback(() => authFetch(`${API}/api/notifications`), [authFetch]);

  useEffect(() => {
    if (!user?.id) return undefined;
    let alive = true;
    const run = () => load().then(r => { if (alive && r.ok) { setItems(asArray(r.data?.items)); setUnread(Number(r.data?.unread) || 0); } });
    run();
    const poll = setInterval(run, 120000);
    const channel = supabase
      .channel(`notif-${user.id}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'notifications', filter: `user_id=eq.${user.id}` }, ({ new: n }) => {
        setItems(prev => [n, ...prev].slice(0, 30));
        setUnread(u => u + 1);
        // Desktop alert for urgent items when the tab is in the background.
        if (URGENT.includes(n.type) && document.hidden && 'Notification' in window && Notification.permission === 'granted') {
          new Notification(n.title, { body: n.body || '' });
        }
      })
      .subscribe();
    return () => { alive = false; clearInterval(poll); supabase.removeChannel(channel); };
  }, [user?.id, load]);

  // Close on outside click / Escape.
  useEffect(() => {
    if (!open) return undefined;
    const onDown = (e) => { if (!wrapRef.current?.contains(e.target)) setOpen(false); };
    const onKey = (e) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('mousedown', onDown); document.removeEventListener('keydown', onKey); };
  }, [open]);

  const toggle = () => {
    setOpen(o => !o);
    // Ask once, on a user gesture, so browsers allow it.
    if ('Notification' in window && Notification.permission === 'default') Notification.requestPermission().catch(() => {});
  };

  const markAll = async () => {
    await authFetch(`${API}/api/notifications/read`, { method: 'POST', body: JSON.stringify({}) });
    setItems(prev => prev.map(n => ({ ...n, read_at: n.read_at || new Date().toISOString() })));
    setUnread(0);
  };

  const openItem = async (n) => {
    if (!n.read_at) {
      authFetch(`${API}/api/notifications/read`, { method: 'POST', body: JSON.stringify({ ids: [n.id] }) });
      setItems(prev => prev.map(x => (x.id === n.id ? { ...x, read_at: new Date().toISOString() } : x)));
      setUnread(u => Math.max(0, u - 1));
    }
    setOpen(false);
    navigate(n.type === 'task_due' || n.type === 'task_assigned' || URGENT.includes(n.type) ? '/app/today' : n.lead_id ? `/app/chat?lead=${n.lead_id}` : '/app/today');
  };

  return (
    <div className="nb-wrap" ref={wrapRef}>
      <button className="header-icon-btn relative" title="Notifications" aria-label={`Notifications${unread ? `, ${unread} unread` : ''}`} aria-expanded={open} onClick={toggle}>
        <Bell size={18} />
        {unread > 0 && <span className="notif-badge">{unread > 99 ? '99+' : unread}</span>}
      </button>
      {open && (
        <div className="nb-panel" role="menu">
          <div className="nb-head">
            <span>Notifications</span>
            {unread > 0 && <button className="eg-btn ghost" onClick={markAll}>Mark all read</button>}
          </div>
          {items.length === 0 && <p className="eg-empty">Nothing yet. Alerts about new leads, response deadlines and tasks show up here.</p>}
          {items.map(n => (
            <button key={n.id} role="menuitem" className={`nb-item ${n.read_at ? '' : 'unread'} ${URGENT.includes(n.type) ? 'urgent' : ''}`} onClick={() => openItem(n)}>
              <div className="t">{n.title}</div>
              {n.body && <div className="b">{n.body}</div>}
              <div className="w">{timeAgo(n.created_at)}</div>
            </button>
          ))}
        </div>
      )}
    </div>
  );
};

export default NotificationBell;
