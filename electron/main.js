'use strict';
/**
 * RETRO PERSONAL DESKTOP — Electron main process.
 * Owns the window, the SQLite database and every privileged operation.
 */
const path = require('node:path');
const { app, BrowserWindow, Menu, dialog, powerMonitor, session, shell } = require('electron');
const { createLogger } = require('./logger');
const { createContext } = require('./context');
const { createHandle } = require('./ipc/handle');
const { registerMemoIpc } = require('./ipc/memo.ipc');
const { registerTodoIpc } = require('./ipc/todo.ipc');
const { registerDiaryIpc } = require('./ipc/diary.ipc');
const { registerSettingsIpc } = require('./ipc/settings.ipc');
const { registerAppIpc, ALLOWED_WHILE_LOCKED } = require('./ipc/app.ipc');
const { createLeaveLock } = require('./services/leavelock.service');
const { chromeColors, MIN_SIZE, TITLE_BAR_HEIGHT, ZOOM } = require('./window-colors');

const DEV_URL = process.env.VITE_DEV_SERVER_URL || null;
const IS_DEV = !app.isPackaged && Boolean(DEV_URL);
const INDEX_HTML = path.join(__dirname, '..', 'dist', 'index.html');
const ICON = path.join(__dirname, '..', 'assets', 'icon', 'icon.png');

// Data lives in userData (never the install folder), so updates and reinstalls keep it.
// Dev runs get their own folder so experiments never touch the installed app's data.
if (process.env.RPD_USER_DATA_DIR) app.setPath('userData', path.resolve(process.env.RPD_USER_DATA_DIR));
else if (IS_DEV) app.setPath('userData', path.join(app.getPath('appData'), 'Retro Personal Desktop (Dev)'));

const userData = app.getPath('userData');
const paths = {
  userData,
  dbPath: path.join(userData, 'data', 'retro-desktop.db'),
  backupDir: path.join(userData, 'backups'),
  logDir: path.join(userData, 'logs'),
};
const logger = createLogger(paths.logDir);

let mainWindow = null;
let ctx = null;
let trashTimer = null;
let leaveLock = null;
let closingAt = 0;
const revealable = new Set();

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (!mainWindow) return;
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.focus();
  });
  app.whenReady().then(start).catch(fatal);
}

function fatal(err) {
  logger.error('fatal startup error', err);
  dialog.showErrorBox(
    '내 메모장',
    `앱을 시작하지 못했습니다.\n\n${err && err.code ? err.message : '데이터 파일을 열 수 없습니다.'}\n\n로그: ${logger.file}`
  );
  app.exit(1);
}

function isTrustedSender(event) {
  const frame = event.senderFrame;
  if (!frame || !mainWindow || frame !== mainWindow.webContents.mainFrame) return false;
  try {
    const url = new URL(frame.url);
    if (IS_DEV) return url.origin === new URL(DEV_URL).origin;
    return url.protocol === 'file:' && path.normalize(decodeURIComponent(url.pathname).replace(/^\/(\w:)/, '$1')) === path.normalize(INDEX_HTML);
  } catch {
    return false;
  }
}

function onLeave(reason) {
  if (!leaveLock || Date.now() - closingAt < 2000) return;
  leaveLock.left(reason);
}

function start() {
  logger.info(`start v${app.getVersion()} (${IS_DEV ? 'dev' : 'prod'})`);
  Menu.setApplicationMenu(null);
  session.defaultSession.setPermissionRequestHandler((_wc, _permission, callback) => callback(false));

  ctx = createContext({
    dbPath: paths.dbPath,
    backupDir: paths.backupDir,
    onAppLocked: (reason) => mainWindow && mainWindow.webContents.send('app:locked', { reason }),
  });

  const purge = () => {
    try {
      const n = ctx.purgeExpiredTrash();
      if (n) logger.info(`purged ${n} expired trash item(s)`);
    } catch (err) {
      logger.error('trash purge failed', err);
    }
  };
  purge();
  trashTimer = setInterval(purge, 6 * 60 * 60 * 1000);

  const handle = createHandle({
    logger,
    isTrustedSender,
    isLocked: () => Boolean(ctx && ctx.appLock && ctx.appLock.isLocked()),
    allowWhileLocked: ALLOWED_WHILE_LOCKED,
  });
  // Leaving the window (another window clicked, minimized, screen locked) locks it at once.
  leaveLock = createLeaveLock({
    appLock: ctx.appLock,
    isEnabled: () => ctx.settings.getAll().lockOnLeave,
    requestLock: (reason) => {
      if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('app:lock-request', { reason });
    },
  });
  powerMonitor.on('lock-screen', () => onLeave('lock-screen'));
  powerMonitor.on('suspend', () => onLeave('suspend'));

  const deps = { ctx, paths, logger, revealable, getWindow: () => mainWindow, duringDialog: leaveLock.duringDialog };
  registerMemoIpc(handle, deps);
  registerTodoIpc(handle, deps);
  registerDiaryIpc(handle, deps);
  registerSettingsIpc(handle, deps);
  registerAppIpc(handle, deps);
  ctx.appLock.touch();

  createWindow();
}

function createWindow() {
  const saved = ctx.settings.getInternal('windowBounds');
  const bounds = saved && saved.width >= MIN_SIZE.width && saved.height >= MIN_SIZE.height ? saved : { width: 1040, height: 720 };
  const colors = chromeColors(ctx.settings.getAll());

  mainWindow = new BrowserWindow({
    ...bounds,
    minWidth: MIN_SIZE.width,
    minHeight: MIN_SIZE.height,
    show: false,
    title: '내 메모장',
    icon: ICON,
    backgroundColor: colors.color,
    titleBarStyle: 'hidden',
    titleBarOverlay: { ...colors, height: TITLE_BAR_HEIGHT },
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
      devTools: IS_DEV,
      zoomFactor: ZOOM,
    },
  });
  if (saved && saved.maximized) mainWindow.maximize();

  mainWindow.once('ready-to-show', () => mainWindow.show());

  const wc = mainWindow.webContents;
  wc.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  wc.on('will-navigate', (event, url) => {
    if (url !== wc.getURL()) event.preventDefault();
  });
  wc.on('will-attach-webview', (event) => event.preventDefault());
  wc.on('render-process-gone', (_e, details) => logger.error(`renderer gone: ${details.reason}`));
  // An editor with unsaved changes holds back close/reload (beforeunload); ask the user here.
  wc.on('will-prevent-unload', (event) => {
    const choice = leaveLock.duringDialog(() => dialog.showMessageBoxSync(mainWindow, {
      type: 'warning',
      title: '내 메모장',
      message: '아직 저장되지 않은 내용이 있습니다.',
      detail: '취소를 누르면 창이 그대로 남고, 메모와 일기는 곧 자동으로 저장됩니다. 그냥 닫으면 저장되지 않은 내용은 사라집니다.',
      buttons: ['그냥 닫기', '취소'],
      defaultId: 1,
      cancelId: 1,
      noLink: true,
    }));
    if (choice === 0) event.preventDefault(); // proceed with closing
  });
  // Typing counts as activity, so the idle auto-lock never locks the window mid-sentence.
  wc.on('before-input-event', (_e, input) => {
    if (input.type === 'keyDown' && ctx && ctx.appLock) ctx.appLock.touch();
  });
  if (IS_DEV) {
    wc.on('before-input-event', (_e, input) => {
      if (input.type === 'keyDown' && input.key === 'F12') wc.toggleDevTools();
    });
  }

  mainWindow.on('blur', () => onLeave('blur'));
  mainWindow.on('minimize', () => onLeave('minimize'));
  mainWindow.on('hide', () => onLeave('hide'));

  mainWindow.on('close', () => {
    closingAt = Date.now(); // the window losing focus while it closes is not "leaving"
    try {
      ctx.settings.setInternal('windowBounds', { ...mainWindow.getNormalBounds(), maximized: mainWindow.isMaximized() });
    } catch (err) {
      logger.warn('could not save window bounds', err);
    }
  });
  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  if (IS_DEV) mainWindow.loadURL(DEV_URL);
  else mainWindow.loadFile(INDEX_HTML);
}

app.on('window-all-closed', () => app.quit());

app.on('will-quit', () => {
  if (trashTimer) clearInterval(trashTimer);
  if (leaveLock) leaveLock.dispose();
  try {
    if (ctx) ctx.close();
    logger.info('quit');
  } catch (err) {
    logger.error('error while closing database', err);
  }
});

process.on('uncaughtException', (err) => logger.error('uncaught exception', err));
process.on('unhandledRejection', (err) => logger.error('unhandled rejection', err));
