'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { makeTempDir, FAST_KDF } = require('./helpers');
const { openDatabase, closeDatabase } = require('../electron/database/db');
const { createVaultRepo } = require('../electron/database/repositories/vault.repo');
const { createMemoRepo } = require('../electron/database/repositories/memo.repo');
const { createVault } = require('../electron/services/vault.service');
const { createMemoService } = require('../electron/services/memo.service');

const PW = 'secret-pass';

function build(file) {
  const db = openDatabase(file);
  const vault = createVault({ repo: createVaultRepo(db), kdfParams: FAST_KDF });
  const memos = createMemoService({ repo: createMemoRepo(db), vault });
  return { db, vault, memos };
}

async function setup({ withVault = true } = {}) {
  const file = path.join(makeTempDir(), 'm.db');
  const ctx = build(file);
  if (withVault) await ctx.vault.setup(PW);
  return { ...ctx, file };
}

test('plain memos are created, listed with preview and fetched', async () => {
  const { memos } = await setup();
  const m = await memos.create({ title: '장보기', content: '우유, 달걀', category: '생활' });
  assert.equal(m.title, '장보기');
  const [item] = memos.list({});
  assert.equal(item.title, '장보기');
  assert.equal(item.preview, '우유, 달걀');
  assert.equal(memos.get(m.id).content, '우유, 달걀');
});

test('empty title falls back to 제목 없음 and title over 200 chars is rejected', async () => {
  const { memos } = await setup();
  assert.equal((await memos.create({ title: '  ', content: 'x' })).title, '제목 없음');
  await assert.rejects(memos.create({ title: 'a'.repeat(201), content: '' }), (e) => e.code === 'VALIDATION');
});

test('search matches title or content and treats % literally', async () => {
  const { memos } = await setup();
  await memos.create({ title: '여행 계획', content: '부산' });
  await memos.create({ title: '할인', content: '50% 세일' });
  assert.equal(memos.list({ query: '부산' }).length, 1);
  assert.equal(memos.list({ query: '여행' }).length, 1);
  assert.equal(memos.list({ query: '%' }).length, 1);
});

test('favorites and category filters work', async () => {
  const { memos } = await setup();
  const a = await memos.create({ title: 'A', content: '', category: '업무' });
  await memos.create({ title: 'B', content: '', category: '생활' });
  memos.setFavorite(a.id, true);
  assert.deepEqual(memos.list({ favoritesOnly: true }).map((m) => m.title), ['A']);
  assert.deepEqual(memos.list({ category: '생활' }).map((m) => m.title), ['B']);
  assert.deepEqual(memos.categories().sort(), ['생활', '업무']);
});

test('creating a locked memo without a password set fails with VAULT_NOT_SET', async () => {
  const { memos } = await setup({ withVault: false });
  await assert.rejects(
    memos.create({ title: 't', content: 'c', locked: true, password: 'x' }),
    (e) => e.code === 'VAULT_NOT_SET'
  );
});

test('locked memo is stored encrypted and never exposed in list or search', async () => {
  const { db, memos } = await setup();
  const m = await memos.create({ title: '비밀제목', content: '비밀내용 abc', locked: true, password: PW });
  const raw = db.prepare('SELECT * FROM memos WHERE id = ?').get(m.id);
  assert.equal(raw.title, null);
  assert.equal(raw.content, null);
  assert.match(raw.encrypted_title, /^v1:/);
  assert.ok(!JSON.stringify(raw).includes('비밀'));

  const list = memos.list({});
  assert.equal(list.length, 1);
  assert.equal(list[0].isLocked, true);
  assert.equal(list[0].title, null);
  assert.equal(list[0].preview, null);
  const wire = JSON.stringify(list);
  assert.ok(!wire.includes('비밀') && !wire.includes('v1:'));
  assert.equal(memos.list({ query: '비밀' }).length, 0);
  assert.equal(memos.list({ query: 'abc' }).length, 0);
  assert.ok(!JSON.stringify(memos.recent(5)).includes('비밀'));
});

test('opening a locked memo needs the password; relock closes it again', async () => {
  const { memos } = await setup();
  const m = await memos.create({ title: '일기', content: '내용', locked: true, password: PW });
  assert.throws(() => memos.get(m.id), (e) => e.code === 'LOCKED');
  await assert.rejects(memos.unlock(m.id, 'wrong-pass'), (e) => e.code === 'BAD_PASSWORD');
  assert.throws(() => memos.get(m.id), (e) => e.code === 'LOCKED');

  const opened = await memos.unlock(m.id, PW);
  assert.equal(opened.title, '일기');
  assert.equal(opened.content, '내용');
  assert.equal(memos.list({})[0].sessionOpen, true);
  assert.equal(memos.list({})[0].title, null);
  assert.equal(memos.get(m.id).content, '내용');

  memos.relock(m.id);
  assert.throws(() => memos.get(m.id), (e) => e.code === 'LOCKED');
});

test('editing an open locked memo re-encrypts; editing a closed one is refused', async () => {
  const { db, memos } = await setup();
  const m = await memos.create({ title: 't', content: 'old', locked: true, password: PW });
  const before = db.prepare('SELECT encrypted_content FROM memos WHERE id = ?').get(m.id).encrypted_content;
  await memos.unlock(m.id, PW);
  const updated = memos.update(m.id, { title: 't2', content: 'new 내용', category: '일반' });
  assert.equal(updated.content, 'new 내용');
  const raw = db.prepare('SELECT * FROM memos WHERE id = ?').get(m.id);
  assert.notEqual(raw.encrypted_content, before);
  assert.equal(raw.content, null);
  memos.relock(m.id);
  assert.throws(() => memos.update(m.id, { title: 'x', content: 'y' }), (e) => e.code === 'LOCKED');
});

test('locking an existing memo needs the right password; removing the lock restores plaintext', async () => {
  const { db, memos } = await setup();
  const m = await memos.create({ title: '공개', content: '평문' });
  await assert.rejects(memos.lock(m.id, 'bad-pass'), (e) => e.code === 'BAD_PASSWORD');
  assert.equal(memos.list({})[0].isLocked, false);
  await memos.lock(m.id, PW);
  assert.equal(db.prepare('SELECT content FROM memos WHERE id = ?').get(m.id).content, null);
  const plain = await memos.removeLock(m.id, PW);
  assert.equal(plain.isLocked, false);
  assert.equal(plain.content, '평문');
  assert.equal(memos.list({ query: '평문' }).length, 1);
});

test('lock state and ciphertext survive closing and reopening the database', async () => {
  const { db, memos, file } = await setup();
  const m = await memos.create({ title: '영구', content: '보존', locked: true, password: PW });
  await memos.unlock(m.id, PW);
  closeDatabase(db);

  const again = build(file);
  assert.equal(again.memos.list({})[0].isLocked, true);
  assert.throws(() => again.memos.get(m.id), (e) => e.code === 'LOCKED');
  assert.equal((await again.memos.unlock(m.id, PW)).content, '보존');
  closeDatabase(again.db);
});

test('deleting a locked memo requires it to be open', async () => {
  const { memos } = await setup();
  const m = await memos.create({ title: 'x', content: 'y', locked: true, password: PW });
  assert.throws(() => memos.remove(m.id), (e) => e.code === 'LOCKED');
  await memos.unlock(m.id, PW);
  memos.remove(m.id);
  assert.equal(memos.list({}).length, 0);
});

test('locked memos still open after the password is changed', async () => {
  const { memos, vault } = await setup();
  const m = await memos.create({ title: 'x', content: '변경 후에도', locked: true, password: PW });
  await vault.changePassword(PW, 'brand-new-pw');
  await assert.rejects(memos.unlock(m.id, PW), (e) => e.code === 'BAD_PASSWORD');
  assert.equal((await memos.unlock(m.id, 'brand-new-pw')).content, '변경 후에도');
});

// Reads the database file and its WAL as raw bytes, the way a disk-forensics tool would.
function rawBytes(file) {
  const fs = require('node:fs');
  return Buffer.concat(['', '-wal'].filter((ext) => fs.existsSync(file + ext)).map((ext) => fs.readFileSync(file + ext)));
}

test('locking an existing plain memo leaves no plaintext in the database or WAL files', async () => {
  const { memos, db, file } = await setup();
  const title = 'PLAIN-TITLE-7f3a9c';
  const body = 'PLAIN-BODY-c41e88 은행 금고 번호 0000';
  const m = await memos.create({ title, content: body });
  // a few edits so older page versions pile up in the WAL, as in normal use
  await memos.update(m.id, { title, content: `${body} v2` });
  await memos.update(m.id, { title, content: body });
  await memos.lock(m.id, PW);

  const live = rawBytes(file);
  assert.ok(!live.includes(Buffer.from('PLAIN-TITLE-7f3a9c')), 'title left on disk while the app runs');
  assert.ok(!live.includes(Buffer.from('PLAIN-BODY-c41e88')), 'body left on disk while the app runs');

  closeDatabase(db);
  const closed = rawBytes(file);
  assert.ok(!closed.includes(Buffer.from('PLAIN-TITLE-7f3a9c')), 'title left in the database file');
  assert.ok(!closed.includes(Buffer.from('PLAIN-BODY-c41e88')), 'body left in the database file');
});
