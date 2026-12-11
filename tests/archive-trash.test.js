'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { makeTempDir, FAST_KDF } = require('./helpers');
const { openDatabase } = require('../electron/database/db');
const { createVaultRepo } = require('../electron/database/repositories/vault.repo');
const { createMemoRepo } = require('../electron/database/repositories/memo.repo');
const { createTodoRepo } = require('../electron/database/repositories/todo.repo');
const { createDiaryRepo } = require('../electron/database/repositories/diary.repo');
const { createArchiveRepo } = require('../electron/database/repositories/archive.repo');
const { createTrashRepo } = require('../electron/database/repositories/trash.repo');
const { createVault } = require('../electron/services/vault.service');
const { createMemoService } = require('../electron/services/memo.service');

async function setup() {
  const db = openDatabase(path.join(makeTempDir(), 'a.db'));
  const vault = createVault({ repo: createVaultRepo(db), kdfParams: FAST_KDF });
  await vault.setup('pw-1234');
  return {
    db,
    memos: createMemoService({ repo: createMemoRepo(db), vault }),
    todos: createTodoRepo(db),
    diaries: createDiaryRepo(db),
    archive: createArchiveRepo(db),
    trash: createTrashRepo(db),
  };
}

const setCreated = (db, table, id, iso) => db.prepare(`UPDATE ${table} SET created_at = ? WHERE id = ?`).run(iso, id);

test('archive merges memos, diaries and completed todos newest first', async () => {
  const { db, memos, todos, diaries, archive } = await setup();
  const m = await memos.create({ title: '메모', content: '내용' });
  setCreated(db, 'memos', m.id, new Date(2026, 10, 5, 10).toISOString());
  diaries.create({ title: '일기', content: '하루', entryDate: '2026-12-02' });
  const t = todos.create({ title: '끝낸 일' });
  todos.toggle(t.id, true);
  db.prepare('UPDATE todos SET completed_at = ? WHERE id = ?').run(new Date(2026, 11, 8, 9).toISOString(), t.id);
  todos.create({ title: '안 끝난 일' });

  const items = archive.list({});
  assert.deepEqual(items.map((i) => `${i.kind}:${i.title}`), ['todo:끝낸 일', 'diary:일기', 'memo:메모']);
  assert.deepEqual(items.map((i) => i.day), ['2026-12-08', '2026-12-02', '2026-11-05']);
  assert.deepEqual(archive.list({ type: 'diary' }).map((i) => i.title), ['일기']);
  assert.deepEqual(archive.list({ month: '2026-11' }).map((i) => i.title), ['메모']);
  assert.deepEqual(archive.months(), [
    { month: '2026-12', count: 2 },
    { month: '2026-11', count: 1 },
  ]);
});

test('archive hides locked memo text and never matches it in search', async () => {
  const { memos, archive } = await setup();
  await memos.create({ title: '숨김제목', content: '숨김내용', locked: true, password: 'pw-1234' });
  await memos.create({ title: '공개', content: '숨김 아님' });
  const all = archive.list({});
  const locked = all.find((i) => i.locked);
  assert.equal(locked.title, null);
  assert.equal(locked.excerpt, null);
  assert.ok(!JSON.stringify(all).includes('숨김제목'));
  assert.deepEqual(archive.list({ query: '숨김' }).map((i) => i.title), ['공개']);
});

test('trash lists deleted items with days left, restores and purges them', async () => {
  const { memos, todos, diaries, trash } = await setup();
  const m = await memos.create({ title: 'm', content: '' });
  const t = todos.create({ title: 't' });
  const d = diaries.create({ content: 'd', entryDate: '2026-12-01' });
  memos.remove(m.id);
  todos.remove(t.id);
  diaries.remove(d.id);

  const items = trash.list({ retentionDays: 30 });
  assert.equal(items.length, 3);
  assert.ok(items.every((i) => i.daysLeft === 30));

  trash.restore('memo', m.id);
  assert.equal(memos.list({}).length, 1);
  trash.purge('todo', t.id);
  assert.deepEqual(trash.list({ retentionDays: 30 }).map((i) => i.kind), ['diary']);
  assert.throws(() => trash.restore('todo', t.id), (e) => e.code === 'NOT_FOUND');
  assert.throws(() => trash.purge('photo', 1), (e) => e.code === 'VALIDATION');
  assert.equal(trash.empty(), 1);
  assert.equal(trash.list({ retentionDays: 30 }).length, 0);
});

test('expired trash is purged automatically; recent trash is kept', async () => {
  const { db, todos, trash } = await setup();
  const old = todos.create({ title: 'old' });
  const fresh = todos.create({ title: 'fresh' });
  todos.remove(old.id);
  todos.remove(fresh.id);
  db.prepare('UPDATE todos SET deleted_at = ? WHERE id = ?').run(new Date(Date.now() - 31 * 86400000).toISOString(), old.id);
  assert.equal(trash.purgeExpired(30), 1);
  assert.deepEqual(trash.list({ retentionDays: 30 }).map((i) => i.title), ['fresh']);
});

test('locked memos in the trash show no title', async () => {
  const { memos, trash } = await setup();
  const m = await memos.create({ title: '비밀', content: 'x', locked: true, password: 'pw-1234' });
  await memos.unlock(m.id, 'pw-1234');
  memos.remove(m.id);
  const [item] = trash.list({ retentionDays: 30 });
  assert.equal(item.locked, true);
  assert.equal(item.title, null);
});
