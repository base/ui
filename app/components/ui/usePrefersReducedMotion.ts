'use client';

import { useSyncExternalStore } from 'react';

const QUERY = '(prefers-reduced-motion: reduce)';

function subscribe(onChange: () => void): () => void {
  const media = window.matchMedia(QUERY);
  media.addEventListener('change', onChange);
  return () => media.removeEventListener('change', onChange);
}

const getSnapshot = () => window.matchMedia(QUERY).matches;
// The server can't know the visitor's setting, so it renders full motion.
const getServerSnapshot = () => false;

/**
 * The visitor's reduced-motion setting, hydration-safe.
 *
 * motion's `useReducedMotion()` reads `matchMedia` on the first client render,
 * so a component that renders a different tree when it is true (the sidebar
 * logo, SlideInUp) disagrees with the server HTML for anyone with Reduce
 * Motion on, and React throws a hydration error. This hook returns `false`
 * during hydration, then re-renders with the real setting and follows changes.
 */
export function usePrefersReducedMotion(): boolean {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}
