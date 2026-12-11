'use strict';
/**
 * Backup = a consistent SQLite snapshot (`VACUUM INTO`) at a path the user picks.
 * Restore validates the file first, snapshots the current data as a safety copy,
 * swaps the database file and re-runs migrations (older backups get upgraded).
 */
const fs = require('node:fs');
const path = require('node:path');
const Database = require('better-sqlite3');
const { AppError, ErrorCodes } = require('../errors');
const { stamp } = require('../database/migrate');

const REQUIRED_TABLES = ['memos', 'todos', 'diaries', 'settings', 'vault'];

const invalid = (message) => new AppError(ErrorCodes.INVALID_BACKUP, message);

function createBackup(db, destPath) {
  if (fs.existsSync(destPath)) fs.rmSync(destPath, { force: true });
  db.prepare('VACUUM INTO ?').run(destPath);
  return { path: destPath, size: fs.statSync(destPath).size };
}

function inspectBackup(filePath, { latestVersion }) {
  if (!fs.existsSync(filePath)) throw invalid('백업 파일을 찾을 수 없습니다.');
  let src;
  try {
    src = new Database(filePath, { readonly: true, fileMustExist: true });
    if (src.pragma('quick_check', { simple: true }) !== 'ok') throw invalid('백업 파일이 손상되었습니다.');
    const version = src.pragma('user_version', { simple: true });
    const tables = new Set(src.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all().map((r) => r.name));
    if (!REQUIRED_TABLES.every((t) => tables.has(t)) || version < 1) {
      throw invalid('RETRO PERSONAL DESKTOP 백업 파일이 아닙니다.');
    }
    if (version > latestVersion) throw invalid('더 새로운 버전의 앱에서 만든 백업입니다. 앱을 업데이트한 뒤 복원해 주세요.');
    const count = (t) => src.prepare(`SELECT COUNT(*) AS n FROM ${t} WHERE deleted_at IS NULL`).get().n;
    return { version, counts: { memos: count('memos'), todos: count('todos'), diaries: count('diaries') } };
  } catch (err) {
    if (err instanceof AppError) throw err;
    throw invalid('백업 파일이 아니거나 손상된 파일입니다.');
  } finally {
    if (src && src.open) src.close();
  }
}

function restoreBackup({ srcPath, currentDb, dbPath, safetyDir, closeDb, reopenDb, latestVersion }) {
  if (path.resolve(srcPath) === path.resolve(dbPath)) throw invalid('현재 사용 중인 데이터 파일은 복원할 수 없습니다.');
  const info = inspectBackup(srcPath, { latestVersion });

  fs.mkdirSync(safetyDir, { recursive: true });
  const safetyPath = path.join(safetyDir, `before-restore-${stamp()}.rpdb`);
  currentDb.prepare('VACUUM INTO ?').run(safetyPath);

  const staged = `${dbPath}.restore-tmp`;
  fs.copyFileSync(srcPath, staged);

  const swapIn = (file, move) => {
    for (const ext of ['-wal', '-shm']) fs.rmSync(dbPath + ext, { force: true });
    if (move) fs.renameSync(file, dbPath);
    else fs.copyFileSync(file, dbPath);
  };

  closeDb();
  try {
    swapIn(staged, true);
    reopenDb();
  } catch (err) {
    try {
      swapIn(safetyPath, false);
      reopenDb();
    } catch {
      /* the safety copy is still on disk for manual recovery */
    }
    fs.rmSync(staged, { force: true });
    throw new AppError(ErrorCodes.IO, `복원하지 못해 이전 데이터로 되돌렸습니다. (${err.code || err.message})`);
  }
  return { safetyPath, version: info.version, counts: info.counts };
}

module.exports = { createBackup, inspectBackup, restoreBackup };
