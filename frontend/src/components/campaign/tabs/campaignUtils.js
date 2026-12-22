import { useEffect, useState } from 'react';
import { useAuth } from '../../../context/AuthContext';

// Non-component helpers for the campaign tabs (kept apart for React fast refresh).
export const API = import.meta.env.VITE_API_URL || 'http://localhost:5050';

export const VARIABLES = [
  { key: '{{first_name}}', label: 'First name' },
  { key: '{{name}}', label: 'Full name' },
  { key: '{{company}}', label: 'Their company' },
  { key: '{{my_company}}', label: 'Your company' },
];

const SAMPLE = { name: 'Rahul Verma', company: 'Acme Corp', my_company: 'Your Company' };
export const renderSample = (text) => String(text || '')
  .replace(/\{\{\s*first_name\s*\}\}/gi, SAMPLE.name.split(' ')[0])
  .replace(/\{\{\s*name\s*\}\}/gi, SAMPLE.name)
  .replace(/\{\{\s*company\s*\}\}/gi, SAMPLE.company)
  .replace(/\{\{\s*my_company\s*\}\}/gi, SAMPLE.my_company)
  .replace(/\{\{\s*source\s*\}\}/gi, 'Website');

export const ACTIVE = ['queued', 'running'];

// History of sends for the given channels, polling while one is running.
export const useSends = (campaignId, channels) => {
  const { authFetch } = useAuth();
  const [sends, setSends] = useState([]);
  const [tick, setTick] = useState(0);
  const chKey = channels.join(',');
  useEffect(() => {
    let alive = true;
    authFetch(`${API}/api/campaigns/${campaignId}/sends`).then(r => {
      if (alive && r.ok) setSends(r.data.filter(s => chKey.split(',').includes(s.channel)));
    });
    return () => { alive = false; };
  }, [authFetch, campaignId, chKey, tick]);
  const active = sends.some(s => ACTIVE.includes(s.status));
  useEffect(() => {
    if (!active) return undefined;
    const t = setInterval(() => setTick(n => n + 1), 2000);
    return () => clearInterval(t);
  }, [active]);
  return { sends, reload: () => setTick(n => n + 1) };
};
