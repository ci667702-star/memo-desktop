'use strict';
/** MEMO + memo vault channels. Locked memo text only leaves the main process after a password check. */

function registerMemoIpc(handle, { ctx }) {
  handle('memo:list', (filters) => ctx.memos.list(filters));
  handle('memo:recent', (limit) => ctx.memos.recent(limit));
  handle('memo:categories', () => ctx.memos.categories());
  handle('memo:get', (id) => ctx.memos.get(id));
  handle('memo:create', (input) => ctx.memos.create(input));
  handle('memo:update', (id, input) => ctx.memos.update(id, input));
  handle('memo:setFavorite', (id, value) => ctx.memos.setFavorite(id, value));
  handle('memo:lock', (id, password) => ctx.memos.lock(id, password));
  handle('memo:removeLock', (id, password) => ctx.memos.removeLock(id, password));
  handle('memo:unlock', (id, password) => ctx.memos.unlock(id, password));
  handle('memo:relock', (id) => ctx.memos.relock(id));
  handle('memo:remove', (id) => ctx.memos.remove(id));

  handle('vault:status', () => ctx.vault.status());
  handle('vault:setup', (password) => ctx.vault.setup(password));
  handle('vault:changePassword', (current, next) => ctx.vault.changePassword(current, next));
  handle('vault:lockAll', () => ctx.vault.lockAll());
}

module.exports = { registerMemoIpc };
