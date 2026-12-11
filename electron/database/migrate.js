'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { AppError, ErrorCodes } = require('../errors');

function getSchemaVersion(db) {
  return db.pragma('user_version', { simple: true });
}

function stamp(date = new Date()) {
  const p = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}${p(date.getMonth() + 1)}${p(date.getDate())}-${p(date.getHours())}${p(
    date.getMinutes()
  )}${p(date.getSeconds())}`;
}

/**
 * Applies every migration newer than the database's `user_version`, each in its
 * own transaction. An existing (non-empty) database is copied to `backupDir`
 * before the first migration runs so an update can never destroy user data.
 */
function runMigrations(db, migrations, { backupDir } = {}) {
  const ordered = [...migrations].sort((a, b) => a.version - b.version);
  const latest = ordered.length ? ordered[ordered.length - 1].version : 0;
  const from = getSchemaVersion(db);

  if (from > latest) {
    throw new AppError(
      ErrorCodes.DB_TOO_NEW,
      '이 데이터는 더 새로운 버전의 앱에서 만들어졌습니다. 앱을 최신 버전으로 업데이트해 주세요.'
    );
  }

  const pending = ordered.filter((m) => m.version > from);
  if (pending.length === 0) return { from, to: from, applied: [], backupPath: null };

  let backupPath = null;
  if (from > 0 && backupDir) {
    fs.mkdirSync(backupDir, { recursive: true });
    backupPath = path.join(backupDir, `pre-migration-v${from}-${stamp()}.rpdb`);
    db.prepare('VACUUM INTO ?').run(backupPath);
  }

  for (const migration of pending) {
    db.transaction(() => {
      migration.up(db);
      db.pragma(`user_version = ${Number(migration.version)}`);
    })();
  }

  return { from, to: pending[pending.length - 1].version, applied: pending.map((m) => m.version), backupPath };
}

module.exports = { runMigrations, getSchemaVersion, stamp };
