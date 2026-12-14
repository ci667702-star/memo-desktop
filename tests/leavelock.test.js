'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createLeaveLock } = require('../electron/services/leavelock.service');

/** A window lock stand-in and a hand-driven clock, so every case runs instantly. */
function rig({ enabled = true, hasPassword = true, locked = false } = {}) {
  const state = { enabled, hasPassword, locked, requests: [], locks: [] };
  const timers = [];
  const appLock = {
    isLocked: () => state.locked,
    status: () => ({ locked: state.locked, hasPassword: state.hasPassword }),
    lock: (reason) => {
      state.locks.push(reason);
      state.locked = true;
    },
  };
  const leave = createLeaveLock({
    appLock,
    isEnabled: () => state.enabled,
    requestLock: (reason) => state.requests.push(reason),
    graceMs: 1500,
    settleMs: 300,
    setTimer: (fn, ms) => {
      const t = { fn, ms, done: false };
      timers.push(t);
      return t;
    },
    clearTimer: (t) => {
      if (t) t.done = true;
    },
  });
  const runTimers = () => {
    for (const t of timers.splice(0)) if (!t.done) t.fn();
  };
  return { state, leave, runTimers, timers };
}

test('leaving the window asks the page to save and lock', () => {
  const { state, leave } = rig();
  assert.equal(leave.left('blur'), true);
  assert.deepEqual(state.requests, ['blur']);
  assert.deepEqual(state.locks, []);
});

test('if the page does not lock in time, the main process locks by itself', () => {
  const { state, leave, runTimers, timers } = rig();
  leave.left('blur');
  assert.equal(timers[0].ms, 1500);
  runTimers();
  assert.deepEqual(state.locks, ['leave']);
});

test('no second lock when the page already locked within the grace time', () => {
  const { state, leave, runTimers } = rig();
  leave.left('blur');
  state.locked = true; // the page saved and called app:lock
  runTimers();
  assert.deepEqual(state.locks, []);
});

test('blur and minimize together send one request', () => {
  const { state, leave } = rig();
  leave.left('blur');
  leave.left('minimize');
  assert.deepEqual(state.requests, ['blur']);
});

test('nothing happens when turned off, already locked, or without a password', () => {
  for (const opts of [{ enabled: false }, { locked: true }, { hasPassword: false }]) {
    const { state, leave, runTimers } = rig(opts);
    assert.equal(leave.left('blur'), false, JSON.stringify(opts));
    runTimers();
    assert.deepEqual(state.requests, [], JSON.stringify(opts));
    assert.deepEqual(state.locks, [], JSON.stringify(opts));
  }
});

test('the app\'s own file dialogs do not count as leaving, until shortly after they close', async () => {
  const { state, leave, runTimers } = rig();
  let release;
  const shown = leave.duringDialog(
    () =>
      new Promise((resolve) => {
        assert.equal(leave.left('blur'), false); // the dialog took focus
        release = resolve;
      })
  );
  release({ canceled: true });
  assert.deepEqual(await shown, { canceled: true });
  assert.equal(leave.left('blur'), false, 'focus is still coming back from the dialog');
  runTimers(); // settle time passes
  assert.equal(leave.left('blur'), true);
  assert.deepEqual(state.requests, ['blur']);
});

test('synchronous dialogs and dialogs that throw are handled too', async () => {
  const { leave, runTimers } = rig();
  assert.equal(leave.duringDialog(() => 2), 2);
  await assert.rejects(leave.duringDialog(async () => {
    throw new Error('boom');
  }), /boom/);
  runTimers();
  assert.equal(leave.left('blur'), true);
});
