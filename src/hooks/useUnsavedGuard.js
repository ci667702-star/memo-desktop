import { useEffect, useId } from 'react';

// Editors with unsaved changes register here. While any is registered, closing or reloading
// the window is held back and the main process asks the user first (see 'will-prevent-unload').
const dirtySources = new Set();

if (typeof window !== 'undefined') {
  window.addEventListener('beforeunload', (event) => {
    if (dirtySources.size === 0) return;
    event.preventDefault();
    event.returnValue = '';
  });
}

/** Marks this editor as holding unsaved changes while `dirty` is true. */
export function useUnsavedGuard(dirty) {
  const id = useId();
  useEffect(() => {
    if (!dirty) return undefined;
    dirtySources.add(id);
    return () => {
      dirtySources.delete(id);
    };
  }, [dirty, id]);
}
