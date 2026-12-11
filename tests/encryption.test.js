'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { FAST_KDF } = require('./helpers');
const enc = require('../electron/services/encryption.service');

const key = () => crypto.randomBytes(32);

test('encrypt/decrypt round-trips Korean text', () => {
  const k = key();
  const payload = enc.encrypt(k, '비밀 일기 — 오늘은 맑음 ☀', 'aad');
  assert.match(payload, /^v1:/);
  assert.equal(enc.decrypt(k, payload, 'aad'), '비밀 일기 — 오늘은 맑음 ☀');
});

test('same plaintext encrypts differently each time (random IV)', () => {
  const k = key();
  assert.notEqual(enc.encrypt(k, 'same', 'a'), enc.encrypt(k, 'same', 'a'));
});

test('tampered ciphertext, wrong AAD and wrong key are all rejected', () => {
  const k = key();
  const payload = enc.encrypt(k, 'secret', 'memo:1:title');
  const parts = payload.split(':');
  const ct = Buffer.from(parts[3], 'base64');
  ct[0] ^= 0xff;
  parts[3] = ct.toString('base64');
  assert.throws(() => enc.decrypt(k, parts.join(':'), 'memo:1:title'), (e) => e.code === 'CRYPTO');
  assert.throws(() => enc.decrypt(k, payload, 'memo:2:title'), (e) => e.code === 'CRYPTO');
  assert.throws(() => enc.decrypt(key(), payload, 'memo:1:title'), (e) => e.code === 'CRYPTO');
});

test('password hashes use a fresh salt and verify only the right password', async () => {
  const a = await enc.hashPassword('hunter22', { params: FAST_KDF });
  const b = await enc.hashPassword('hunter22', { params: FAST_KDF });
  assert.notEqual(a.salt, b.salt);
  assert.notEqual(a.hash, b.hash);
  assert.equal(await enc.verifyPassword('hunter22', a), true);
  assert.equal(await enc.verifyPassword('hunter23', a), false);
});

test('deriveKey is deterministic per salt and differs across salts', async () => {
  const s1 = enc.randomSalt();
  const s2 = enc.randomSalt();
  const k1 = await enc.deriveKey('pw-1234', s1, FAST_KDF);
  const k1b = await enc.deriveKey('pw-1234', s1, FAST_KDF);
  const k2 = await enc.deriveKey('pw-1234', s2, FAST_KDF);
  assert.equal(k1.length, 32);
  assert.ok(k1.equals(k1b));
  assert.ok(!k1.equals(k2));
});

test('wrapKey/unwrapKey protects a data key with a key-encryption key', () => {
  const kek = key();
  const dek = enc.generateDataKey();
  const wrapped = enc.wrapKey(kek, dek);
  assert.ok(enc.unwrapKey(kek, wrapped).equals(dek));
  assert.throws(() => enc.unwrapKey(key(), wrapped), (e) => e.code === 'CRYPTO');
});
