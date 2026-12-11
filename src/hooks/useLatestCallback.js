import { useCallback, useLayoutEffect, useRef } from 'react';

/**
 * Returns a function with a stable identity that always runs the latest `fn`.
 * Use it for callbacks that outlive the render that created them — modal submit handlers,
 * toast actions ("되돌리기"), timers — so they reload with the current filters, not old ones.
 */
export function useLatestCallback(fn) {
  const ref = useRef(fn);
  useLayoutEffect(() => {
    ref.current = fn;
  });
  return useCallback((...args) => ref.current(...args), []);
}

/**
 * Wraps a loader so only the newest call may apply its result: a slow response for an old
 * search can no longer overwrite the list of a newer one.
 */
export function useLatestOnly() {
  const seq = useRef(0);
  return useCallback(() => {
    const n = ++seq.current;
    return () => n === seq.current;
  }, []);
}
