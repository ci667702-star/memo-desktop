'use strict';
/**
 * Crypto primitives for locked memos (Node `crypto` only, no third-party code).
 *
 *  - Password verification: scrypt(password, verifier_salt) compared in constant time.
 *  - Key derivation:        scrypt(password, kdf_salt) -> 256-bit key-encryption key (KEK).
 *  - Content encryption:    AES-256-GCM with a random 96-bit IV and caller-supplied AAD.
 *
 * Payload format: "v1:<iv b64>:<tag b64>:<ciphertext b64>".
 */
const crypto = require('node:crypto');
const { AppError, ErrorCodes } = require('../errors');

const KDF_DEFAULTS = Object.freeze({ N: 32768, r: 8, p: 1 });
const KEY_BYTES = 32;
const IV_BYTES = 12;
const VERSION = 'v1';
const DEK_AAD = 'rpd:vault:dek';

function cryptoError() {
  return new AppError(ErrorCodes.CRYPTO, '암호화된 데이터를 해독할 수 없습니다. 데이터가 손상되었거나 키가 올바르지 않습니다.');
}

function randomSalt(bytes = 16) {
  return crypto.randomBytes(bytes).toString('base64');
}

function scrypt(password, saltB64, params = KDF_DEFAULTS, keylen = KEY_BYTES) {
  const { N, r, p } = params;
  return new Promise((resolve, reject) => {
    crypto.scrypt(
      String(password).normalize('NFC'),
      Buffer.from(saltB64, 'base64'),
      keylen,
      { N, r, p, maxmem: 256 * N * r },
      (err, key) => (err ? reject(err) : resolve(key))
    );
  });
}

async function hashPassword(password, { salt = randomSalt(), params = KDF_DEFAULTS } = {}) {
  const hash = await scrypt(password, salt, params);
  return { hash: hash.toString('base64'), salt, params: { ...params } };
}

async function verifyPassword(password, { hash, salt, params }) {
  const expected = Buffer.from(hash, 'base64');
  const actual = await scrypt(password, salt, params, expected.length);
  return actual.length === expected.length && crypto.timingSafeEqual(actual, expected);
}

function deriveKey(password, salt, params = KDF_DEFAULTS) {
  return scrypt(password, salt, params);
}

function generateDataKey() {
  return crypto.randomBytes(KEY_BYTES);
}

function encrypt(key, plaintext, aad) {
  const iv = crypto.randomBytes(IV_BYTES);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  cipher.setAAD(Buffer.from(aad, 'utf8'));
  const ct = Buffer.concat([cipher.update(String(plaintext), 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return [VERSION, iv.toString('base64'), tag.toString('base64'), ct.toString('base64')].join(':');
}

function decryptToBuffer(key, payload, aad) {
  const parts = typeof payload === 'string' ? payload.split(':') : [];
  if (parts.length !== 4 || parts[0] !== VERSION) throw cryptoError();
  try {
    const [, ivB64, tagB64, ctB64] = parts;
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(ivB64, 'base64'));
    decipher.setAAD(Buffer.from(aad, 'utf8'));
    decipher.setAuthTag(Buffer.from(tagB64, 'base64'));
    return Buffer.concat([decipher.update(Buffer.from(ctB64, 'base64')), decipher.final()]);
  } catch {
    throw cryptoError();
  }
}

function decrypt(key, payload, aad) {
  return decryptToBuffer(key, payload, aad).toString('utf8');
}

function wrapKey(kek, dek) {
  return encrypt(kek, dek.toString('base64'), DEK_AAD);
}

function unwrapKey(kek, wrapped) {
  const dek = Buffer.from(decrypt(kek, wrapped, DEK_AAD), 'base64');
  if (dek.length !== KEY_BYTES) throw cryptoError();
  return dek;
}

module.exports = {
  KDF_DEFAULTS,
  randomSalt,
  hashPassword,
  verifyPassword,
  deriveKey,
  generateDataKey,
  encrypt,
  decrypt,
  wrapKey,
  unwrapKey,
};
