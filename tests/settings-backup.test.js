'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Database = require('better-sqlite3');
const { makeTempDir, FAST_KDF } = require('./helpers');
const { openDatabase, closeDatabase } = require('../electron/database/db');
const { LATEST_SCHEMA_VERSION } = require('../electron/database/migrations');
const { createSettings } = require('../electron/database/repositories/settings.repo');
const { createVaultRepo } = require('../electron/database/repositories/vault.repo');
const { createMemoRepo } = require('../electron/database/repositories/memo.repo');
const { createTodoRepo } = require('../electron/database/repositories/todo.repo');
const { createVault } = require('../electron/services/vault.service');
const { createMemoService } = require('../electron/services/memo.service');
const backup = require('../electron/services/backup.service');

test('settings return defaults, persist valid values and reject unknown ones', () => {
  const db = openDatabase(path.join(makeTempDir(), 's.db'));
  const settings = createSettings(db);
  assert.deepEqual(settings.getAll(), {
    theme: 'light',
    accent: 'peach',
    fontSize: 'm',
    autoLockMinutes: 5,
    trashRetentionDays: 30,
    nickname: '',
    lockOnLeave: true,
  });
  assert.equal(settings.set('theme', 'dark').theme, 'dark');
  assert.equal(settings.set('lockOnLeave', false).lockOnLeave, false);
  assert.throws(() => settings.set('lockOnLeave', 'yes'), (e) => e.code === 'VALIDATION');
  assert.equal(settings.set('accent', 'mint').accent, 'mint');
  assert.throws(() => settings.set('accent', 'blue'), (e) => e.code === 'VALIDATION');
  assert.equal(settings.set('autoLockMinutes', 10).autoLockMinutes, 10);
  assert.throws(() => settings.set('theme', 'purple'), (e) => e.code === 'VALIDATION');
  assert.throws(() => settings.set('isAdmin', true), (e) => e.code === 'VALIDATION');
  assert.throws(() => settings.set('nickname', 'x'.repeat(21)), (e) => e.code === 'VALIDATION');
  settings.setInternal('windowBounds', { width: 1300, height: 900 });
  assert.deepEqual(settings.getInternal('windowBounds'), { width: 1300, height: 900 });
  assert.equal(settings.getAll().windowBounds, undefined);
  assert.equal(createSettings(db).getAll().theme, 'dark');
});

test('values saved by the retro version are read as the new theme and desk colour', () => {
  const db = openDatabase(path.join(makeTempDir(), 's.db'));
  const put = db.prepare("INSERT OR REPLACE INTO settings (key, value, updated_at) VALUES (?, ?, '2026-01-01T00:00:00.000Z')");
  const settings = createSettings(db);
  for (const [stored, expected] of [['electric', 'light'], ['xerox', 'light'], ['night', 'dark']]) {
    put.run('theme', JSON.stringify(stored));
    assert.equal(settings.getAll().theme, expected, stored);
  }
  for (const old of ['blue', 'red', 'green', 'mono']) {
    put.run('accent', JSON.stringify(old));
    assert.equal(settings.getAll().accent, 'peach', old);
  }
});

function makeApp(dir) {
  const dbPath = path.join(dir, 'retro.db');
  const ctx = { dbPath, db: openDatabase(dbPath) };
  ctx.services = () => {
    const vault = createVault({ repo: createVaultRepo(ctx.db), kdfParams: FAST_KDF });
    return { vault, memos: createMemoService({ repo: createMemoRepo(ctx.db), vault }), todos: createTodoRepo(ctx.db) };
  };
  ctx.close = () => closeDatabase(ctx.db);
  ctx.reopen = () => {
    ctx.db = openDatabase(dbPath);
  };
  return ctx;
}

const restoreOpts = (app, src, safetyDir) => ({
  srcPath: src,
  currentDb: app.db,
  dbPath: app.dbPath,
  safetyDir,
  closeDb: app.close,
  reopenDb: app.reopen,
  latestVersion: LATEST_SCHEMA_VERSION,
});

test('backup then restore brings data back, including locked memos', async () => {
  const dir = makeTempDir();
  const app = makeApp(dir);
  let s = app.services();
  await s.vault.setup('pw-1234');
  const m = await s.memos.create({ title: '금고', content: '백업될 비밀', locked: true, password: 'pw-1234' });
  s.todos.create({ title: '백업 전 할 일' });

  const file = path.join(dir, 'my-backup.rpdb');
  const result = backup.createBackup(app.db, file);
  assert.ok(result.size > 0);
  assert.deepEqual(backup.inspectBackup(file, { latestVersion: LATEST_SCHEMA_VERSION }).counts, { memos: 1, todos: 1, diaries: 0 });

  s.todos.create({ title: '백업 후 할 일' });
  const restored = backup.restoreBackup(restoreOpts(app, file, path.join(dir, 'safety')));
  assert.ok(fs.existsSync(restored.safetyPath));

  s = app.services();
  assert.deepEqual(s.todos.list({}).map((t) => t.title), ['백업 전 할 일']);
  assert.equal((await s.memos.unlock(m.id, 'pw-1234')).content, '백업될 비밀');
  app.close();
});

test('backup overwrites an existing destination file', () => {
  const dir = makeTempDir();
  const app = makeApp(dir);
  const file = path.join(dir, 'b.rpdb');
  fs.writeFileSync(file, 'old');
  backup.createBackup(app.db, file);
  assert.equal(backup.inspectBackup(file, { latestVersion: LATEST_SCHEMA_VERSION }).version, LATEST_SCHEMA_VERSION);
  app.close();
});

test('restoring a non-database file is refused and current data stays', () => {
  const dir = makeTempDir();
  const app = makeApp(dir);
  app.services().todos.create({ title: '그대로' });
  const bogus = path.join(dir, 'notes.rpdb');
  fs.writeFileSync(bogus, 'this is not sqlite at all, just text '.repeat(50));
  assert.throws(() => backup.restoreBackup(restoreOpts(app, bogus, path.join(dir, 'safety'))), (e) => e.code === 'INVALID_BACKUP');
  assert.deepEqual(app.services().todos.list({}).map((t) => t.title), ['그대로']);
  app.close();
});

test('backups from a newer app version or without our tables are refused', () => {
  const dir = makeTempDir();
  const newer = path.join(dir, 'newer.rpdb');
  const d1 = openDatabase(newer);
  d1.pragma(`user_version = ${LATEST_SCHEMA_VERSION + 1}`);
  d1.close();
  assert.throws(() => backup.inspectBackup(newer, { latestVersion: LATEST_SCHEMA_VERSION }), (e) => e.code === 'INVALID_BACKUP');

  const foreign = path.join(dir, 'foreign.db');
  const d2 = new Database(foreign);
  d2.exec('CREATE TABLE stuff (id INTEGER)');
  d2.pragma('user_version = 1');
  d2.close();
  assert.throws(() => backup.inspectBackup(foreign, { latestVersion: LATEST_SCHEMA_VERSION }), (e) => e.code === 'INVALID_BACKUP');
});
