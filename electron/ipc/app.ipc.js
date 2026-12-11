'use strict';
/** Window lock channels. app:status, app:unlock and app:touch stay open while the window is locked. */
function registerAppIpc(handle, { ctx }) {
  handle('app:status', () => ctx.appLock.status());
  handle('app:lock', () => ctx.appLock.lock('manual'));
  handle('app:unlock', (password) => ctx.appLock.unlock(password));
  handle('app:touch', () => {
    ctx.appLock.touch();
  });
}

const ALLOWED_WHILE_LOCKED = new Set(['app:status', 'app:unlock', 'app:touch', 'settings:getAll']);

module.exports = { registerAppIpc, ALLOWED_WHILE_LOCKED };
