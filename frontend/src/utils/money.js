import { useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext';

const API = import.meta.env.VITE_API_URL || 'http://localhost:5050';
let cached = null;      // currency code once known
let inflight = null;    // shared request so many components trigger one fetch

// Company currency from Branding settings (defaults to INR).
export function useCurrency() {
  const { authFetch } = useAuth();
  const [cur, setCur] = useState(cached || 'INR');
  useEffect(() => {
    if (cached) return undefined;
    let alive = true;
    inflight = inflight || authFetch(`${API}/api/settings/branding`)
      .then(r => (r.ok && r.data?.currency) || 'INR').catch(() => 'INR');
    inflight.then(c => { cached = c; if (alive) setCur(c); });
    return () => { alive = false; };
  }, [authFetch]);
  return cur;
}

const fmts = new Map();
export function formatMoney(n, currency = 'INR', { decimals = 0, compact = false } = {}) {
  if (n == null || Number.isNaN(Number(n))) return '—';
  const key = `${currency}|${decimals}|${compact}`;
  if (!fmts.has(key)) {
    fmts.set(key, new Intl.NumberFormat(currency === 'INR' ? 'en-IN' : undefined, {
      style: 'currency', currency, maximumFractionDigits: decimals, minimumFractionDigits: 0,
      ...(compact ? { notation: 'compact' } : {}),
    }));
  }
  return fmts.get(key).format(Number(n));
}

export const useMoney = () => {
  const cur = useCurrency();
  return (n, opts) => formatMoney(n, cur, opts);
};
