'use strict';
const fs = require('node:fs');
const path = require('node:path');
const Database = require('better-sqlite3');
const { runMigrations } = require('./migrate');
const { MIGRATIONS } = require('./migrations');

/**
 * Opens (creating if needed) the SQLite file and brings its schema up to date.
 * Only the main process ever calls this.
 */
function openDatabase(filePath, { migrations = MIGRATIONS, backupDir } = {}) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const db = new Database(filePath);
  try {
    db.pragma('journal_mode = WAL');
    // Overwrite deleted or replaced content with zeros, so text a memo had before it was
    // locked (or a purged item) cannot be recovered from free space in the file.
    db.pragma('secure_delete = ON');
    db.pragma('foreign_keys = ON');
    db.pragma('busy_timeout = 3000');
    runMigrations(db, migrations, { backupDir });
  } catch (err) {
    db.close();
    throw err;
  }
  return db;
}

/** Folds the WAL back into the main file and closes the handle. */
function closeDatabase(db) {
  if (!db || !db.open) return;
  try {
    db.pragma('wal_checkpoint(TRUNCATE)');
  } finally {
    db.close();
  }
}

module.exports = { openDatabase, closeDatabase };
