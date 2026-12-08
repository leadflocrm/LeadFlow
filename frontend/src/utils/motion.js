import { useSyncExternalStore } from 'react';

// True when the user asked the OS for less motion. Charts and large transitions respect it.
const query = '(prefers-reduced-motion: reduce)';
const subscribe = (cb) => {
  const m = window.matchMedia?.(query);
  m?.addEventListener?.('change', cb);
  return () => m?.removeEventListener?.('change', cb);
};
export const useReducedMotion = () => useSyncExternalStore(subscribe, () => !!window.matchMedia?.(query).matches, () => false);
