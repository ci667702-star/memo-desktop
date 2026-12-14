'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { makeTempDir, FAST_KDF } = require('./helpers');
const { openDatabase, closeDatabase } = require('../electron/database/db');
const { createVaultRepo } = require('../electron/database/repositories/vault.repo');
const { createSettings } = require('../electron/database/repositories/settings.repo');
const { createVault } = require('../electron/services/vault.service');
const { createAppLock } = require('../electron/services/applock.service');
const { createHandle } = require('../electron/ipc/handle');

const PW = 'pw-pw-pw';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function build(file, opts = {}) {
  const db = openDatabase(file);
  const settings = createSettings(db);
  const vault = createVault({ repo: createVaultRepo(db), kdfParams: FAST_KDF, autoLockMs: 0 });
  const appLock = createAppLock({ settings, vault, ...opts });
  return { db, settings, vault, appLock };
}

async function setup(opts) {
  const file = path.join(makeTempDir(), 'a.db');
  const ctx = build(file, opts);
  await ctx.vault.setup(PW);
  return { ...ctx, file };
}

test('locking needs a password to exist', () => {
  const { appLock } = build(path.join(makeTempDir(), 'a.db'));
  assert.equal(appLock.status().hasPassword, false);
  assert.throws(() => appLock.lock(), { code: 'VAULT_NOT_SET' });
  assert.equal(appLock.isLocked(), false);
});

test('lock closes every secret memo session and reports why', async () => {
  const reasons = [];
  const { appLock, vault } = await setup({ onLocked: (r) => reasons.push(r) });
  vault.openSession(7, await vault.unlockKey(PW));
  appLock.lock();
  assert.equal(appLock.isLocked(), true);
  assert.equal(vault.isSessionOpen(7), false);
  assert.deepEqual(reasons, ['manual']);
});

test('the locked state survives closing and reopening the database', async () => {
  const { appLock, db, file } = await setup();
  appLock.lock();
  closeDatabase(db);
  const again = build(file);
  assert.equal(again.appLock.isLocked(), true);
  assert.equal(again.appLock.status().locked, true);
});

test('unlock needs the right password and clears the stored state', async () => {
  const { appLock, db, file } = await setup();
  appLock.lock();
  await assert.rejects(appLock.unlock('nope'), { code: 'BAD_PASSWORD' });
  assert.equal(appLock.isLocked(), true);
  await appLock.unlock(PW);
  assert.equal(appLock.isLocked(), false);
  closeDatabase(db);
  assert.equal(build(file).appLock.isLocked(), false);
});

test('five wrong passwords block tries for 30 seconds', async () => {
  let t = 1_000_000;
  const { appLock } = await setup({ now: () => t });
  appLock.lock();
  for (let i = 0; i < 5; i++) await assert.rejects(appLock.unlock('wrong'), { code: 'BAD_PASSWORD' });
  await assert.rejects(appLock.unlock(PW), { code: 'TOO_MANY_TRIES' });
  assert.equal(appLock.status().retryAfterMs, 30000);
  t += 29_000;
  await assert.rejects(appLock.unlock(PW), { code: 'TOO_MANY_TRIES' });
  t += 1_000;
  await appLock.unlock(PW);
  assert.equal(appLock.isLocked(), false);
});

test('idle time locks the window; activity postpones it', async () => {
  const reasons = [];
  const { appLock } = await setup({ autoLockMs: 120, onLocked: (r) => reasons.push(r) });
  appLock.touch();
  for (let i = 0; i < 5; i++) {
    await sleep(50);
    appLock.touch();
  }
  assert.equal(appLock.isLocked(), false, 'locked while the user was active');
  await sleep(220);
  assert.equal(appLock.isLocked(), true);
  assert.deepEqual(reasons, ['idle']);
});

test('no idle lock without a password, and none when turned off', async () => {
  const noPw = build(path.join(makeTempDir(), 'a.db'), { autoLockMs: 30 });
  noPw.appLock.touch();
  await sleep(80);
  assert.equal(noPw.appLock.isLocked(), false);

  const { appLock } = await setup({ autoLockMs: 30 });
  appLock.setAutoLockMinutes(0);
  appLock.touch();
  await sleep(80);
  assert.equal(appLock.isLocked(), false);
});

test('the IPC gate refuses data channels while locked and allows the lock screen ones', async () => {
  const handlers = new Map();
  const fakeIpc = { handle: (ch, fn) => handlers.set(ch, fn) };
  let locked = true;
  const handle = createHandle({
    ipcMain: fakeIpc,
    logger: { warn() {}, error() {} },
    isTrustedSender: () => true,
    isLocked: () => locked,
    allowWhileLocked: new Set(['app:status']),
  });
  handle('memo:list', () => ['secret']);
  handle('app:status', () => ({ locked }));

  const refused = await handlers.get('memo:list')({});
  assert.equal(refused.ok, false);
  assert.equal(refused.error.code, 'APP_LOCKED');
  assert.equal((await handlers.get('app:status')({})).ok, true);

  locked = false;
  assert.deepEqual(await handlers.get('memo:list')({}), { ok: true, data: ['secret'] });
});
