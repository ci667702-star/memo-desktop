'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { makeTempDir } = require('./helpers');
const { openDatabase } = require('../electron/database/db');
const { runMigrations, getSchemaVersion } = require('../electron/database/migrate');
const { MIGRATIONS, LATEST_SCHEMA_VERSION } = require('../electron/database/migrations');

function setup() {
  const dir = makeTempDir();
  return { file: path.join(dir, 'retro.db'), backupDir: path.join(dir, 'backups') };
}

test('fresh database is migrated to the latest schema with all tables', () => {
  const { file, backupDir } = setup();
  const db = openDatabase(file, { backupDir });
  assert.equal(getSchemaVersion(db), LATEST_SCHEMA_VERSION);
  const tables = db
    .prepare("SELECT name FROM sqlite_master WHERE type = 'table'")
    .all()
    .map((r) => r.name);
  for (const t of ['memos', 'todos', 'diaries', 'settings', 'vault']) {
    assert.ok(tables.includes(t), `missing table ${t}`);
  }
  db.close();
});

test('reopening an up-to-date database applies nothing and writes no backup', () => {
  const { file, backupDir } = setup();
  openDatabase(file, { backupDir }).close();
  const db = openDatabase(file, { backupDir });
  const result = runMigrations(db, MIGRATIONS, { backupDir });
  assert.deepEqual(result.applied, []);
  assert.equal(result.backupPath, null);
  assert.equal(fs.existsSync(backupDir), false);
  db.close();
});

test('upgrading an existing database backs it up first and keeps its rows', () => {
  const { file, backupDir } = setup();
  let db = openDatabase(file, { backupDir });
  db.prepare(
    "INSERT INTO todos (title, created_at, updated_at) VALUES ('keep me', '2026-01-01', '2026-01-01')"
  ).run();
  db.close();

  const next = {
    version: LATEST_SCHEMA_VERSION + 1,
    name: 'test_extra_column',
    up: (d) => d.exec('ALTER TABLE todos ADD COLUMN extra TEXT'),
  };
  db = openDatabase(file, { backupDir, migrations: [...MIGRATIONS, next] });
  assert.equal(getSchemaVersion(db), LATEST_SCHEMA_VERSION + 1);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM todos').get().n, 1);
  const backups = fs.readdirSync(backupDir);
  assert.equal(backups.length, 1);
  assert.match(backups[0], new RegExp(`^pre-migration-v${LATEST_SCHEMA_VERSION}-`));
  db.close();
});

test('a failing migration rolls back and leaves the version unchanged', () => {
  const { file, backupDir } = setup();
  openDatabase(file, { backupDir }).close();
  const broken = {
    version: LATEST_SCHEMA_VERSION + 1,
    name: 'broken',
    up: (d) => {
      d.exec('CREATE TABLE half_done (id INTEGER)');
      throw new Error('boom');
    },
  };
  assert.throws(() => openDatabase(file, { backupDir, migrations: [...MIGRATIONS, broken] }), /boom/);
  const db = openDatabase(file, { backupDir });
  assert.equal(getSchemaVersion(db), LATEST_SCHEMA_VERSION);
  const half = db.prepare("SELECT name FROM sqlite_master WHERE name = 'half_done'").get();
  assert.equal(half, undefined);
  db.close();
});

test('a database written by a newer app version is refused', () => {
  const { file, backupDir } = setup();
  const db = openDatabase(file, { backupDir });
  db.pragma(`user_version = ${LATEST_SCHEMA_VERSION + 5}`);
  db.close();
  assert.throws(() => openDatabase(file, { backupDir }), (err) => err.code === 'DB_TOO_NEW');
});

test('locked memos cannot keep plaintext columns (DB constraint)', () => {
  const { file, backupDir } = setup();
  const db = openDatabase(file, { backupDir });
  assert.throws(() =>
    db
      .prepare(
        "INSERT INTO memos (title, content, is_locked, encrypted_title, encrypted_content, created_at, updated_at) VALUES ('secret', 'x', 1, 'a', 'b', 'now', 'now')"
      )
      .run()
  );
  db.close();
});
