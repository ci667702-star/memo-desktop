'use strict';
/**
 * Lock the window as soon as the user leaves it: another window is clicked, the window is
 * minimized or hidden, or the computer is locked or put to sleep.
 *
 * Leaving first asks the page to lock (requestLock), so it can save text typed a moment ago
 * before data channels close. If the page has not locked after graceMs, the main process locks
 * by itself, so a stuck page can never keep the window open.
 *
 * The app's own file dialogs take focus away from the window too; wrap them in duringDialog so
 * choosing a backup or export file does not lock the window. Focus comes back a moment after a
 * dialog closes, hence settleMs.
 */
function createLeaveLock({
  appLock,
  isEnabled,
  requestLock,
  graceMs = 1500,
  settleMs = 300,
  setTimer = setTimeout,
  clearTimer = clearTimeout,
}) {
  let dialogs = 0;
  let pending = null;

  function left(reason) {
    if (dialogs > 0 || !isEnabled() || appLock.isLocked() || !appLock.status().hasPassword) return false;
    if (pending) return true;
    requestLock(reason);
    pending = setTimer(() => {
      pending = null;
      if (!appLock.isLocked()) appLock.lock('leave');
    }, graceMs);
    if (pending && pending.unref) pending.unref();
    return true;
  }

  function release() {
    const t = setTimer(() => {
      dialogs = Math.max(0, dialogs - 1);
    }, settleMs);
    if (t && t.unref) t.unref();
  }

  /** Runs fn (sync or async) with leave-locking held off; returns what fn returns. */
  function duringDialog(fn) {
    dialogs += 1;
    let result;
    try {
      result = fn();
    } catch (err) {
      release();
      throw err;
    }
    if (result && typeof result.then === 'function') return Promise.resolve(result).finally(release);
    release();
    return result;
  }

  return {
    left,
    duringDialog,
    dispose() {
      if (pending) clearTimer(pending);
      pending = null;
    },
  };
}

module.exports = { createLeaveLock };
