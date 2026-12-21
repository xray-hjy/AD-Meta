import { useCallback, useState, useSyncExternalStore } from 'react';
import { HOME_MOTION } from '../motion/motionConfig';

const pinnedQuery = `(min-width: ${HOME_MOTION.desktopWidth}px) and (min-height: ${HOME_MOTION.minimumHeight}px) and (prefers-reduced-motion: no-preference)`;
const reduceQuery = '(prefers-reduced-motion: reduce)';
function useMedia(query) {
  const subscribe = useCallback(callback => {
    const media = window.matchMedia?.(query);
    media?.addEventListener('change', callback);
    return () => media?.removeEventListener('change', callback);
  }, [query]);
  const getSnapshot = useCallback(() => window.matchMedia?.(query).matches || false, [query]);
  return useSyncExternalStore(subscribe, getSnapshot, () => false);
}
const preferenceKey = 'ad-meta:home:static';
export default function useHomeEnvironment() {
  const desktop = useMedia(pinnedQuery);
  const systemReduced = useMedia(reduceQuery);
  const [staticMode, setStaticMode] = useState(() => {
    try { return localStorage.getItem(preferenceKey) === 'true'; } catch { return false; }
  });
  const toggleStatic = () => {
    setStaticMode(!staticMode);
    try { localStorage.setItem(preferenceKey, String(!staticMode)); } catch { /* Keep the page setting. */ }
  };
  const reducedMotion = systemReduced || staticMode;
  return { pinned: desktop && !reducedMotion, reducedMotion, toggleStatic: systemReduced ? null : toggleStatic };
}
