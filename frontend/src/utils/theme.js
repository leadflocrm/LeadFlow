import { useSyncExternalStore } from 'react';

// Theme preference: 'system' | 'light' | 'dark' (stored per device).
// index.html applies it before first paint; this module keeps it in sync afterwards.
const KEY = 'lf_theme';
const listeners = new Set();
const mq = typeof window !== 'undefined' ? window.matchMedia('(prefers-color-scheme: dark)') : null;

const read = () => { try { return localStorage.getItem(KEY) || 'system'; } catch { return 'system'; } };
let pref = typeof window !== 'undefined' ? read() : 'system';

export const resolve = (p) => (p === 'system' ? (mq?.matches ? 'dark' : 'light') : p);

export function applyTheme(p = pref) {
  const t = resolve(p);
  const root = document.documentElement;
  root.dataset.theme = t;
  root.style.colorScheme = t;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', t === 'dark' ? '#10131c' : '#ffffff');
}

export function setTheme(p) {
  pref = p;
  try { localStorage.setItem(KEY, p); } catch { /* private mode: keep for this session only */ }
  // Smooth cross-fade between themes, without animating everything on every later change.
  document.documentElement.classList.add('theme-switching');
  applyTheme(p);
  setTimeout(() => document.documentElement.classList.remove('theme-switching'), 350);
  listeners.forEach(fn => fn());
}

mq?.addEventListener('change', () => { if (pref === 'system') { applyTheme('system'); listeners.forEach(fn => fn()); } });

const subscribe = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };
export function useTheme() {
  const preference = useSyncExternalStore(subscribe, () => pref, () => 'system');
  return { preference, theme: resolve(preference), setTheme };
}
