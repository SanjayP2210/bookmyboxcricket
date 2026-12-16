import { useCallback, useSyncExternalStore } from 'react';

/** Tailwind `lg` breakpoint (64rem): the sidebar is permanent at or above it, a drawer below it. */
export const DESKTOP_MEDIA_QUERY = '(min-width: 64rem)';

/** False on phones and tablets, where the business app shows tabs and cards instead of the sidebar and tables. */
export function useIsDesktop(): boolean {
  return useMediaQuery(DESKTOP_MEDIA_QUERY);
}

export function useMediaQuery(query: string): boolean {
  const subscribe = useCallback(
    (onChange: () => void) => {
      const mediaQueryList = window.matchMedia(query);
      mediaQueryList.addEventListener('change', onChange);
      return () => mediaQueryList.removeEventListener('change', onChange);
    },
    [query],
  );

  return useSyncExternalStore(
    subscribe,
    () => window.matchMedia(query).matches,
    () => false,
  );
}
