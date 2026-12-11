'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { makeTempDir, FAST_KDF } = require('./helpers');
const { openDatabase } = require('../electron/database/db');
const { createVaultRepo } = require('../electron/database/repositories/vault.repo');
const { createVault } = require('../electron/services/vault.service');

function setup(opts = {}) {
  const dir = makeTempDir();
  const db = openDatabase(path.join(dir, 'v.db'));
  const vault = createVault({ repo: createVaultRepo(db), kdfParams: FAST_KDF, ...opts });
  return { db, vault };
}

test('setup stores only a verifier and a wrapped key, never the password', async () => {
  const { db, vault } = setup();
  assert.equal(vault.status().initialized, false);
  await vault.setup('my-secret-pw');
  assert.equal(vault.status().initialized, true);
  const row = db.prepare('SELECT * FROM vault').get();
  assert.ok(!JSON.stringify(row).includes('my-secret-pw'));
  await assert.rejects(vault.setup('another-pw'), (e) => e.code === 'VAULT_EXISTS');
});

test('passwords shorter than 4 characters are rejected', async () => {
  const { vault } = setup();
  await assert.rejects(vault.setup('abc'), (e) => e.code === 'VALIDATION');
});

test('unlockKey needs the right password', async () => {
  const { vault } = setup();
  await assert.rejects(vault.unlockKey('whatever'), (e) => e.code === 'VAULT_NOT_SET');
  await vault.setup('right-pw');
  await assert.rejects(vault.unlockKey('wrong-pw'), (e) => e.code === 'BAD_PASSWORD');
  const dek = await vault.unlockKey('right-pw');
  assert.equal(dek.length, 32);
});

test('changing the password keeps the same data key', async () => {
  const { vault } = setup();
  await vault.setup('old-pass');
  const before = await vault.unlockKey('old-pass');
  await assert.rejects(vault.changePassword('nope', 'new-pass'), (e) => e.code === 'BAD_PASSWORD');
  await vault.changePassword('old-pass', 'new-pass');
  await assert.rejects(vault.unlockKey('old-pass'), (e) => e.code === 'BAD_PASSWORD');
  assert.ok((await vault.unlockKey('new-pass')).equals(before));
});

test('sessions hold the key only while a memo is open', async () => {
  const { vault } = setup();
  await vault.setup('pw-pw-pw');
  assert.throws(() => vault.sessionKey(), (e) => e.code === 'LOCKED');
  const dek = await vault.unlockKey('pw-pw-pw');
  vault.openSession(7, dek);
  vault.openSession(9, dek);
  assert.deepEqual(vault.status().unlockedMemoIds.sort(), [7, 9]);
  assert.ok(vault.sessionKey().equals(dek));
  vault.closeSession(7);
  assert.ok(vault.isSessionOpen(9));
  vault.closeSession(9);
  assert.equal(vault.status().sessionOpen, false);
  assert.throws(() => vault.sessionKey(), (e) => e.code === 'LOCKED');
});

test('lockAll and the idle timer both wipe every session', async () => {
  let autoLocked = 0;
  const { vault } = setup({ autoLockMs: 40, onAutoLock: () => autoLocked++ });
  await vault.setup('pw-pw-pw');
  const dek = await vault.unlockKey('pw-pw-pw');
  vault.openSession(1, dek);
  vault.lockAll();
  assert.equal(vault.status().sessionOpen, false);

  vault.openSession(2, await vault.unlockKey('pw-pw-pw'));
  await new Promise((r) => setTimeout(r, 120));
  assert.equal(autoLocked, 1);
  assert.equal(vault.isSessionOpen(2), false);
});

test('user activity (keepAlive) postpones the idle lock while a memo is open', async () => {
  let autoLocked = 0;
  const { vault } = setup({ autoLockMs: 120, onAutoLock: () => autoLocked++ });
  await vault.setup('pw-pw-pw');
  vault.openSession(1, await vault.unlockKey('pw-pw-pw'));
  // keep typing every 50ms for 300ms: longer than the 120ms idle limit
  for (let i = 0; i < 6; i++) {
    await new Promise((r) => setTimeout(r, 50));
    vault.keepAlive();
  }
  assert.equal(autoLocked, 0, 'locked while the user was still typing');
  assert.equal(vault.isSessionOpen(1), true);
  // then stop: the idle lock still happens
  await new Promise((r) => setTimeout(r, 200));
  assert.equal(autoLocked, 1);
  assert.equal(vault.isSessionOpen(1), false);
});

test('keepAlive with nothing open does not start a timer', async () => {
  let autoLocked = 0;
  const { vault } = setup({ autoLockMs: 30, onAutoLock: () => autoLocked++ });
  vault.keepAlive();
  await new Promise((r) => setTimeout(r, 80));
  assert.equal(autoLocked, 0);
});
