import { useSyncExternalStore } from 'react';

/**
 * Whether a CSS media query matches, kept up to date. The server and the first
 * client render assume `serverValue`, so pick the common case.
 */
export function useMediaQuery(query: string, serverValue: boolean): boolean {
  return useSyncExternalStore(
    (notify) => {
      const list = window.matchMedia(query);
      list.addEventListener('change', notify);
      return () => list.removeEventListener('change', notify);
    },
    () => window.matchMedia(query).matches,
    () => serverValue,
  );
}
