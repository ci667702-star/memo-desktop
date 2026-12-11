'use strict';
/**
 * Owns the open database and every service built on it. Restore closes and
 * reopens the database, so IPC handlers always read services from `ctx`.
 */
const { openDatabase, closeDatabase } = require('./database/db');
const { createVaultRepo } = require('./database/repositories/vault.repo');
const { createMemoRepo } = require('./database/repositories/memo.repo');
const { createTodoRepo } = require('./database/repositories/todo.repo');
const { createDiaryRepo } = require('./database/repositories/diary.repo');
const { createArchiveRepo } = require('./database/repositories/archive.repo');
const { createTrashRepo } = require('./database/repositories/trash.repo');
const { createSettings } = require('./database/repositories/settings.repo');
const { createVault } = require('./services/vault.service');
const { createMemoService } = require('./services/memo.service');
const { createAppLock } = require('./services/applock.service');

function createContext({ dbPath, backupDir, onAppLocked }) {
  const ctx = { dbPath, backupDir };

  ctx.open = () => {
    ctx.db = openDatabase(dbPath, { backupDir });
    ctx.settings = createSettings(ctx.db);
    const { autoLockMinutes } = ctx.settings.getAll();
    // The window lock owns the idle timer now; locking the window closes every secret memo.
    ctx.vault = createVault({ repo: createVaultRepo(ctx.db), autoLockMs: 0 });
    if (ctx.appLock) ctx.appLock.dispose();
    ctx.appLock = createAppLock({
      settings: ctx.settings,
      vault: ctx.vault,
      autoLockMs: autoLockMinutes * 60000,
      onLocked: onAppLocked,
    });
    ctx.memos = createMemoService({ repo: createMemoRepo(ctx.db), vault: ctx.vault });
    ctx.todos = createTodoRepo(ctx.db);
    ctx.diaries = createDiaryRepo(ctx.db);
    ctx.archive = createArchiveRepo(ctx.db);
    ctx.trash = createTrashRepo(ctx.db);
  };

  ctx.close = () => {
    if (ctx.appLock) ctx.appLock.dispose();
    if (ctx.vault) ctx.vault.lockAll();
    closeDatabase(ctx.db);
  };

  ctx.purgeExpiredTrash = () => ctx.trash.purgeExpired(ctx.settings.getAll().trashRetentionDays);

  ctx.open();
  return ctx;
}

module.exports = { createContext };
