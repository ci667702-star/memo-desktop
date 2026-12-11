'use strict';
/**
 * The memo vault: one app password protecting a random data key (DEK).
 *
 * Lock and encryption are deliberately separate:
 *  - *Encryption* is how locked memos are stored: AES-GCM under the DEK, which only
 *    ever exists on disk wrapped by a key derived from the password.
 *  - *Lock/unlock* is access: a memo is readable only while it has an open session,
 *    and a session is opened only after the password is re-entered for that memo.
 * The DEK stays in main-process memory only while at least one session is open.
 */
const enc = require('./encryption.service');
const validate = require('./validate');
const { AppError, ErrorCodes } = require('../errors');

function createVault({ repo, kdfParams = enc.KDF_DEFAULTS, autoLockMs = 5 * 60 * 1000, onAutoLock } = {}) {
  let dek = null;
  const sessions = new Set();
  let timer = null;
  let idleMs = autoLockMs;

  const requireRow = () => {
    const row = repo.get();
    if (!row) throw new AppError(ErrorCodes.VAULT_NOT_SET, '먼저 설정에서 메모 잠금 비밀번호를 만들어 주세요.');
    return row;
  };

  async function buildRow(password, key) {
    const verifier = await enc.hashPassword(password, { params: kdfParams });
    const kdfSalt = enc.randomSalt();
    const kek = await enc.deriveKey(password, kdfSalt, kdfParams);
    return {
      verifier_hash: verifier.hash,
      verifier_salt: verifier.salt,
      kdf_salt: kdfSalt,
      kdf_params: JSON.stringify(kdfParams),
      wrapped_key: enc.wrapKey(kek, key),
      now: validate.nowIso(),
    };
  }

  function clearTimer() {
    if (timer) clearTimeout(timer);
    timer = null;
  }

  function touch() {
    clearTimer();
    if (sessions.size === 0 || !idleMs) return;
    timer = setTimeout(() => {
      lockAll();
      if (onAutoLock) onAutoLock();
    }, idleMs);
    if (timer.unref) timer.unref();
  }

  function wipeKey() {
    if (dek) dek.fill(0);
    dek = null;
  }

  function lockAll() {
    sessions.clear();
    wipeKey();
    clearTimer();
  }

  return {
    status() {
      return {
        initialized: Boolean(repo.get()),
        sessionOpen: sessions.size > 0,
        unlockedMemoIds: [...sessions],
        autoLockMinutes: idleMs ? Math.round(idleMs / 60000) : 0,
      };
    },

    async setup(password) {
      validate.password(password);
      if (repo.get()) throw new AppError(ErrorCodes.VAULT_EXISTS, '비밀번호가 이미 설정되어 있습니다. 비밀번호 변경을 이용해 주세요.');
      const key = enc.generateDataKey();
      repo.insert(await buildRow(password, key));
      key.fill(0);
    },

    /** Verifies the password and returns a copy of the data key. Throws BAD_PASSWORD. */
    async unlockKey(password) {
      const row = requireRow();
      if (typeof password !== 'string' || password.length === 0) {
        throw new AppError(ErrorCodes.BAD_PASSWORD, '비밀번호가 올바르지 않습니다.');
      }
      const params = JSON.parse(row.kdf_params);
      const ok = await enc.verifyPassword(password, { hash: row.verifier_hash, salt: row.verifier_salt, params });
      if (!ok) throw new AppError(ErrorCodes.BAD_PASSWORD, '비밀번호가 올바르지 않습니다.');
      const kek = await enc.deriveKey(password, row.kdf_salt, params);
      return enc.unwrapKey(kek, row.wrapped_key);
    },

    async changePassword(current, next) {
      validate.password(next, { label: '새 비밀번호' });
      const key = await this.unlockKey(current);
      repo.update(await buildRow(next, key));
      key.fill(0);
    },

    openSession(memoId, key) {
      if (!dek) dek = Buffer.from(key);
      sessions.add(memoId);
      touch();
    },

    closeSession(memoId) {
      sessions.delete(memoId);
      if (sessions.size === 0) lockAll();
      else touch();
    },

    isSessionOpen(memoId) {
      return sessions.has(memoId);
    },

    sessionKey() {
      if (!dek || sessions.size === 0) throw new AppError(ErrorCodes.LOCKED, '잠긴 메모입니다. 비밀번호를 입력해 열어 주세요.');
      touch();
      return dek;
    },

    /** The user is active (typing in the window): restart the idle countdown if a memo is open. */
    keepAlive() {
      if (sessions.size > 0) touch();
    },

    setAutoLockMinutes(minutes) {
      idleMs = Math.max(0, Number(minutes) || 0) * 60000;
      touch();
    },

    lockAll,
  };
}

module.exports = { createVault };
