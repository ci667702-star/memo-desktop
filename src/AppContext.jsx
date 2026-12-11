import { createContext, useContext, useEffect, useRef } from 'react';

export const PAGES = ['home', 'memo', 'todo', 'diary', 'archive', 'settings'];

export const AppContext = createContext(null);

export function useApp() {
  return useContext(AppContext);
}

/**
 * Lets the current page answer a global shortcut ('new' | 'save' | 'find')
 * or guard navigation ('leave', resolving false to stay).
 */
export function useShortcut(action, handler) {
  const { registerShortcut } = useApp();
  const ref = useRef(handler);
  ref.current = handler;
  useEffect(() => registerShortcut(action, (...args) => ref.current(...args)), [action, registerShortcut]);
}
