import { useSyncExternalStore } from 'react';

// Live media-query match (re-renders when the screen crosses the breakpoint).
export function useMediaQuery(query) {
  return useSyncExternalStore(
    (cb) => { const m = window.matchMedia(query); m.addEventListener('change', cb); return () => m.removeEventListener('change', cb); },
    () => window.matchMedia(query).matches,
    () => false,
  );
}
export const useIsPhone = () => useMediaQuery('(max-width: 768px)');
