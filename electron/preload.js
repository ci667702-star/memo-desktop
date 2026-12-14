'use strict';
/**
 * The only bridge between the renderer and the main process.
 * Exposes a fixed set of named calls as `window.retro`; no Node APIs, no raw ipcRenderer.
 */
const { contextBridge, ipcRenderer } = require('electron');

const CHANNELS = {
  memo: ['list', 'recent', 'categories', 'get', 'create', 'update', 'setFavorite', 'lock', 'removeLock', 'unlock', 'relock', 'remove'],
  vault: ['status', 'setup', 'changePassword', 'lockAll'],
  app: ['status', 'lock', 'unlock', 'touch'],
  todo: ['list', 'get', 'create', 'update', 'toggle', 'remove', 'stats', 'calendar', 'categories'],
  diary: ['list', 'recent', 'get', 'create', 'update', 'remove', 'calendar', 'tags', 'export'],
  archive: ['list', 'months'],
  trash: ['list', 'restore', 'purge', 'empty'],
  settings: ['getAll', 'set'],
  backup: ['create', 'pickRestore', 'restore'],
  system: ['info', 'openDataFolder', 'showItemInFolder'],
};

const EVENTS = new Set(['app:locked', 'app:lock-request']);

const api = {};
for (const [ns, methods] of Object.entries(CHANNELS)) {
  api[ns] = {};
  for (const method of methods) {
    const channel = `${ns}:${method}`;
    api[ns][method] = (...args) => ipcRenderer.invoke(channel, ...args);
  }
}

api.on = (event, callback) => {
  if (!EVENTS.has(event) || typeof callback !== 'function') throw new Error(`Unknown event: ${event}`);
  const listener = (_event, payload) => callback(payload);
  ipcRenderer.on(event, listener);
  return () => ipcRenderer.removeListener(event, listener);
};

contextBridge.exposeInMainWorld('retro', api);
