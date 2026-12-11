'use strict';
/**
 * Minimal file logger for the main process. It records events and error stacks
 * only — never IPC payloads, memo text, passwords or keys.
 */
const fs = require('node:fs');
const path = require('node:path');

const MAX_BYTES = 1024 * 1024;

function createLogger(dir) {
  const file = path.join(dir, 'main.log');
  try {
    fs.mkdirSync(dir, { recursive: true });
    if (fs.existsSync(file) && fs.statSync(file).size > MAX_BYTES) {
      fs.renameSync(file, path.join(dir, 'main.old.log'));
    }
  } catch {
    /* logging must never crash the app */
  }

  const write = (level, message, err) => {
    const line = `${new Date().toISOString()} [${level}] ${message}${err ? ` :: ${err.code || ''} ${err.stack || err.message || err}` : ''}\n`;
    try {
      fs.appendFileSync(file, line, 'utf8');
    } catch {
      /* ignore */
    }
    if (process.env.VITE_DEV_SERVER_URL) process.stdout.write(line);
  };

  return {
    file,
    info: (msg) => write('INFO', msg),
    warn: (msg, err) => write('WARN', msg, err),
    error: (msg, err) => write('ERROR', msg, err),
  };
}

module.exports = { createLogger };
