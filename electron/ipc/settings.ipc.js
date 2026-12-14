'use strict';
/** SETTINGS, ARCHIVE/TRASH, BACKUP/RESTORE and app-info channels. */
const path = require('node:path');
const crypto = require('node:crypto');
const { app, dialog, shell } = require('electron');
const v = require('../services/validate');
const backup = require('../services/backup.service');
const { getSchemaVersion, stamp } = require('../database/migrate');
const { LATEST_SCHEMA_VERSION } = require('../database/migrations');
const { AppError, ErrorCodes } = require('../errors');
const { chromeColors, TITLE_BAR_HEIGHT } = require('../window-colors');

function registerSettingsIpc(handle, { ctx, paths, getWindow, revealable, logger, duringDialog = (fn) => fn() }) {
  handle('settings:getAll', () => ctx.settings.getAll());
  handle('settings:set', (key, value) => {
    const all = ctx.settings.set(key, value);
    if (key === 'autoLockMinutes') ctx.appLock.setAutoLockMinutes(all.autoLockMinutes);
    if (key === 'theme') {
      const win = getWindow();
      if (win && !win.isDestroyed()) {
        const colors = chromeColors(all);
        win.setBackgroundColor(colors.color);
        if (process.platform !== 'darwin') win.setTitleBarOverlay({ ...colors, height: TITLE_BAR_HEIGHT });
      }
    }
    if (key === 'trashRetentionDays') ctx.purgeExpiredTrash();
    return all;
  });

  handle('archive:list', (filters) => ctx.archive.list(filters));
  handle('archive:months', () => ctx.archive.months());

  handle('trash:list', () => ctx.trash.list({ retentionDays: ctx.settings.getAll().trashRetentionDays }));
  handle('trash:restore', (kind, id) => ctx.trash.restore(kind, id));
  handle('trash:purge', (kind, id) => ctx.trash.purge(kind, id));
  handle('trash:empty', () => ctx.trash.empty());

  handle('backup:create', async () => {
    const result = await duringDialog(() =>
      dialog.showSaveDialog(getWindow(), {
        title: '데이터 백업',
        defaultPath: path.join(app.getPath('documents'), `retro-desktop-backup-${stamp()}.rpdb`),
        buttonLabel: '백업 저장',
        filters: [{ name: '내 메모장 백업', extensions: ['rpdb'] }],
      })
    );
    if (result.canceled || !result.filePath) return { canceled: true };
    let target = result.filePath;
    if (path.extname(target).toLowerCase() !== '.rpdb') target += '.rpdb';
    const info = backup.createBackup(ctx.db, target);
    revealable.add(target);
    logger.info('backup created');
    return { canceled: false, path: target, fileName: path.basename(target), size: info.size };
  });

  // Restore is two-step: pick + inspect (renderer shows what will be restored), then confirm.
  const pending = new Map();
  handle('backup:pickRestore', async () => {
    const result = await duringDialog(() =>
      dialog.showOpenDialog(getWindow(), {
        title: '복원할 백업 파일 선택',
        properties: ['openFile'],
        filters: [
          { name: '내 메모장 백업', extensions: ['rpdb', 'db', 'sqlite'] },
          { name: '모든 파일', extensions: ['*'] },
        ],
      })
    );
    if (result.canceled || !result.filePaths[0]) return { canceled: true };
    const file = result.filePaths[0];
    const info = backup.inspectBackup(file, { latestVersion: LATEST_SCHEMA_VERSION });
    const token = crypto.randomUUID();
    pending.clear();
    pending.set(token, file);
    return { canceled: false, token, fileName: path.basename(file), ...info };
  });

  handle('backup:restore', (token) => {
    const file = pending.get(token);
    if (!file) throw new AppError(ErrorCodes.VALIDATION, '복원할 파일을 다시 선택해 주세요.');
    pending.clear();
    const result = backup.restoreBackup({
      srcPath: file,
      currentDb: ctx.db,
      dbPath: ctx.dbPath,
      safetyDir: paths.backupDir,
      closeDb: ctx.close,
      reopenDb: ctx.open,
      latestVersion: LATEST_SCHEMA_VERSION,
    });
    ctx.purgeExpiredTrash();
    revealable.add(result.safetyPath);
    logger.info('backup restored');
    return { safetyFileName: path.basename(result.safetyPath), counts: result.counts };
  });

  handle('system:info', () => ({
    appName: '내 메모장',
    appVersion: app.getVersion(),
    electron: process.versions.electron,
    chrome: process.versions.chrome,
    node: process.versions.node,
    platform: `${process.platform} ${process.arch}`,
    isPackaged: app.isPackaged,
    userDataPath: paths.userData,
    dbPath: ctx.dbPath,
    backupDir: paths.backupDir,
    logFile: logger.file,
    schemaVersion: getSchemaVersion(ctx.db),
  }));

  handle('system:openDataFolder', async () => {
    const error = await shell.openPath(paths.userData);
    if (error) throw new AppError(ErrorCodes.IO, '폴더를 열지 못했습니다.');
  });

  handle('system:showItemInFolder', (filePath) => {
    const target = v.text(filePath, { max: 1000 });
    if (!revealable.has(target)) throw new AppError(ErrorCodes.FORBIDDEN, '열 수 없는 경로입니다.');
    shell.showItemInFolder(target);
  });
}

module.exports = { registerSettingsIpc };
