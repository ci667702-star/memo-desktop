'use strict';
/**
 * Window lock: while locked, the main process refuses every data request (see ipc/handle.js),
 * so the lock cannot be bypassed by reloading the page or calling the bridge directly.
 * The state is stored in the settings table, so closing or killing the app keeps it locked.
 *
 * This is a screen lock, not encryption: plain memos, todos and diaries stay readable on disk.
 * The password is the vault password; secret memo sessions are closed on every lock.
 */
const { AppError, ErrorCodes } = require('../errors');

function createAppLock({
  settings,
  vault,
  autoLockMs = 5 * 60 * 1000,
  onLocked,
  now = Date.now,
  maxTries = 5,
  cooldownMs = 30000,
}) {
  let locked = settings.getInternal('appLocked') === true;
  let idleMs = autoLockMs;
  let timer = null;
  let failures = 0;
  let blockedUntil = 0;

  const hasPassword = () => vault.status().initialized;

  function clearTimer() {
    if (timer) clearTimeout(timer);
    timer = null;
  }

  function lock(reason = 'manual') {
    if (!hasPassword()) {
      throw new AppError(ErrorCodes.VAULT_NOT_SET, '창을 잠그려면 먼저 비밀번호를 만들어 주세요.');
    }
    clearTimer();
    vault.lockAll();
    if (!locked) {
      locked = true;
      settings.setInternal('appLocked', true);
    }
    if (onLocked) onLocked(reason);
  }

  function touch() {
    clearTimer();
    if (locked || !idleMs || !hasPassword()) return;
    timer = setTimeout(() => {
      timer = null;
      if (!locked && hasPassword()) lock('idle');
    }, idleMs);
    if (timer.unref) timer.unref();
  }

  const retryAfterMs = () => Math.max(0, blockedUntil - now());

  return {
    isLocked: () => locked,

    status() {
      return {
        locked,
        hasPassword: hasPassword(),
        retryAfterMs: retryAfterMs(),
        autoLockMinutes: idleMs ? Math.round(idleMs / 60000) : 0,
      };
    },

    lock,

    async unlock(password) {
      if (!locked) return;
      const wait = retryAfterMs();
      if (wait > 0) {
        throw new AppError(
          ErrorCodes.TOO_MANY_TRIES,
          `비밀번호를 여러 번 틀렸습니다. ${Math.ceil(wait / 1000)}초 뒤에 다시 입력해 주세요.`,
          { retryAfterMs: wait }
        );
      }
      try {
        const key = await vault.unlockKey(password);
        key.fill(0);
      } catch (err) {
        if (err && err.code === ErrorCodes.BAD_PASSWORD) {
          failures += 1;
          if (failures >= maxTries) {
            failures = 0;
            blockedUntil = now() + cooldownMs;
          }
        }
        throw err;
      }
      failures = 0;
      blockedUntil = 0;
      locked = false;
      settings.setInternal('appLocked', false);
      touch();
    },

    touch,

    setAutoLockMinutes(minutes) {
      idleMs = Math.max(0, Number(minutes) || 0) * 60000;
      touch();
    },

    dispose: clearTimer,
  };
}

module.exports = { createAppLock };
