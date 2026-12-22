import { Phone, MessageCircle, Mail, CalendarCheck, RotateCw } from 'lucide-react';
import { useState, useEffect } from 'react';

export const API = import.meta.env.VITE_API_URL || 'http://localhost:5050';

// Re-render every `ms` so countdowns stay live.
export const useNow = (ms = 30000) => {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(t);
  }, [ms]);
  return now;
};

const fmtMins = (m) => (m < 60 ? `${m}m` : m < 1440 ? `${Math.floor(m / 60)}h ${m % 60}m` : `${Math.floor(m / 1440)}d`);

// "Due in 4m" / "12m late" with a severity class.
export const deadline = (iso, now) => {
  const diff = Math.round((new Date(iso).getTime() - now) / 60000);
  if (diff < 0) return { text: `${fmtMins(-diff)} late`, cls: 'late' };
  if (diff <= 5) return { text: `due in ${fmtMins(diff)}`, cls: 'soon' };
  return { text: `due in ${fmtMins(diff)}`, cls: 'ok' };
};

export const timeAgo = (iso, now = Date.now()) => {
  const m = Math.round((now - new Date(iso).getTime()) / 60000);
  if (m < 1) return 'just now';
  return `${fmtMins(m)} ago`;
};

export const fmtDue = (iso) => {
  const d = new Date(iso);
  const today = new Date();
  const tomorrow = new Date(); tomorrow.setDate(today.getDate() + 1);
  const time = d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  if (d.toDateString() === today.toDateString()) return `Today ${time}`;
  if (d.toDateString() === tomorrow.toDateString()) return `Tomorrow ${time}`;
  return `${d.toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' })} ${time}`;
};

// Value for <input type="datetime-local"> in the user's local time.
export const toLocalInput = (date) => {
  const d = new Date(date);
  d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
  return d.toISOString().slice(0, 16);
};

export const tomorrowAt = (hour) => { const d = new Date(); d.setDate(d.getDate() + 1); d.setHours(hour, 0, 0, 0); return d; };

export const TASK_TYPES = [
  { id: 'call', label: 'Call', icon: Phone },
  { id: 'whatsapp', label: 'WhatsApp', icon: MessageCircle },
  { id: 'email', label: 'Email', icon: Mail },
  { id: 'meeting', label: 'Meeting', icon: CalendarCheck },
  { id: 'follow_up', label: 'Follow up', icon: RotateCw },
];
// Icon component for a task type (falls back to "follow up").
export const taskIcon = (t) => (TASK_TYPES.find(x => x.id === t)?.icon) || RotateCw;

