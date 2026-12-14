// End-to-end smoke test: drives the real Electron app (built renderer + real SQLite) with Playwright.
// Run: npm run test:e2e   (builds the renderer first)
//      npm run test:e2e:packaged   (after npm run dist: same checks against release/win-unpacked)
// Uses a throwaway data folder via RPD_USER_DATA_DIR, so your own data is never touched.
// Native file dialogs are replaced inside the main process with fixed paths in that folder.
import { _electron as electron } from 'playwright-core';
import electronPath from 'electron';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const ART = path.join(ROOT, 'tests', 'e2e', 'artifacts');
fs.mkdirSync(ART, { recursive: true });
const USER_DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'rpd-e2e-'));
const OUT = path.join(USER_DATA, 'out');
fs.mkdirSync(OUT, { recursive: true });

const PW = 'test-pass-1234';
const NEW_PW = 'new-pass-5678';
const LAST_WORDS = '잠그기 직전에 쓴 문장';
const SECRET_TITLE = '비밀 금고 메모';
const SECRET_BODY = 'top secret content 42 — 은행 금고 번호';

const results = [];
let app;
let win;

async function step(name, fn) {
  const t = Date.now();
  try {
    await fn();
    results.push({ name, ok: true });
    console.log(`PASS  ${name} (${Date.now() - t}ms)`);
  } catch (err) {
    results.push({ name, ok: false, err });
    console.log(`FAIL  ${name}\n      ${String(err && err.stack ? err.stack : err).split('\n').slice(0, 4).join('\n      ')}`);
    if (win) await win.screenshot({ path: path.join(ART, `FAIL-${results.length}.png`) }).catch(() => {});
  }
}
function assert(cond, msg) {
  if (!cond) throw new Error(msg);
}
const shot = (name) => win.screenshot({ path: path.join(ART, `${name}.png`) });

// RPD_E2E_EXE="release/win-unpacked/Retro Personal Desktop.exe" runs the same checks against the packaged app.
const PACKAGED_EXE = process.env.RPD_E2E_EXE ? path.resolve(ROOT, process.env.RPD_E2E_EXE) : null;

async function launch() {
  app = await electron.launch({
    executablePath: PACKAGED_EXE || electronPath,
    args: PACKAGED_EXE ? [] : [ROOT],
    env: { ...process.env, RPD_USER_DATA_DIR: USER_DATA, VITE_DEV_SERVER_URL: '' },
  });
  win = await app.firstWindow();
  await win.waitForSelector('.app, .lock-screen', { timeout: 20000 });
  await win.evaluate(() => document.fonts.ready);
}

/** Replace native dialogs in the main process. */
async function stubSave(filePath) {
  await app.evaluate(({ dialog }, p) => {
    dialog.showSaveDialog = async () => ({ canceled: false, filePath: p });
  }, filePath);
}
async function stubOpen(filePath) {
  await app.evaluate(({ dialog }, p) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [p] });
  }, filePath);
}

const NAV = { memo: '메모', todo: '할 일', diary: '일기', trash: '휴지통', settings: '설정' };
const go = async (page) => {
  await win.locator('.topbar').getByRole('button', { name: NAV[page], exact: true }).click();
  await win.locator('.topbar .pill.is-on', { hasText: NAV[page] }).first().waitFor();
  await win.waitForTimeout(150);
};
const toast = (text) => win.locator('.toast', { hasText: text }).first().waitFor({ timeout: 8000 });
const saved = () => win.locator('.save-state.is-saved').waitFor({ timeout: 8000 });
/** Calls the preload API and returns the raw envelope, so refusals can be checked too. */
const raw = (ns, method, ...args) => win.evaluate(([n, m, a]) => window.retro[n][m](...a), [ns, method, args]);
const call = async (ns, method, ...args) => {
  const r = await raw(ns, method, ...args);
  if (!r.ok) throw new Error(`${ns}.${method}: ${r.error.code} ${r.error.message}`);
  return r.data;
};
const unlockWindow = async (password) => {
  await win.locator('#lock-password').fill(password);
  await win.locator('#lock-password').press('Enter');
  await win.locator('.topbar').waitFor({ timeout: 10000 });
};
const openSecret = async (password) => {
  await win.locator('.memo-row.is-locked .row-button').click();
  await win.getByRole('button', { name: '비밀번호로 열기' }).click();
  const dialog = win.getByRole('dialog', { name: '비밀 메모 열기' });
  await dialog.getByLabel('비밀번호').fill(password);
  await dialog.getByRole('button', { name: '열기' }).click();
  return dialog;
};

function ymd(offsetDays) {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

try {
  await launch();
  // On by default. Off while testing, so clicking elsewhere on this computer cannot lock the
  // window halfway through a step; the leave-lock step turns it back on and fakes the events.
  assert((await call('settings', 'getAll')).lockOnLeave === true, 'lock-on-leave is not on by default');
  await call('settings', 'set', 'lockOnLeave', false);

  await step('Opens on memos (no home page), drawn at 65% size; Ctrl+1-3 switch pages', async () => {
    await win.locator('.memo-page').waitFor();
    const bg = await win.evaluate(() => getComputedStyle(document.body).backgroundColor);
    assert(bg === 'rgb(250, 243, 230)', `window background is not the card colour: ${bg}`);
    const zoom = await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].webContents.getZoomFactor());
    assert(Math.abs(zoom - 0.65) < 0.001, `page zoom is ${zoom}, not 0.65`);
    const pills = await win.locator('.topbar .nav-full').allInnerTexts();
    assert(!pills.some((t) => t.trim() === '홈'), `home button still in the top bar: ${pills}`);
    await win.keyboard.press('Control+2');
    await win.locator('.todo-card').waitFor();
    await win.keyboard.press('Control+3');
    await win.locator('.diary-page').waitFor();
    await win.keyboard.press('Control+1');
    await win.locator('.memo-page').waitFor();
    await shot('01-start');
  });

  await step('MEMO saves by itself while typing, kept across pages', async () => {
    await win.keyboard.press('Control+N');
    await win.getByLabel('제목').fill('장보기 목록');
    await win.getByLabel('내용').fill('우유, 달걀, 식빵');
    await saved();
    await go('todo');
    await go('memo');
    await win.locator('.memo-row', { hasText: '장보기 목록' }).locator('.row-button').click();
    assert((await win.getByLabel('내용').inputValue()) === '우유, 달걀, 식빵', 'memo text not kept');
    await win.getByLabel('내용').fill('우유, 달걀, 식빵\n토요일 오전');
    await saved();
    assert((await call('memo', 'list', { query: '토요일' })).length === 1, 'search does not find the saved text');
    await shot('02-memo');
  });

  await step('Ctrl+L right after typing: asks to create a password, keeps the text, locks the window', async () => {
    await win.getByLabel('내용').fill(`우유, 달걀, 식빵\n${LAST_WORDS}`);
    await win.keyboard.press('Control+L'); // well inside the 0.6 s autosave delay
    const dialog = win.getByRole('dialog', { name: '비밀번호 만들기' });
    await dialog.waitFor();
    await dialog.getByLabel('새 비밀번호').fill(PW);
    await dialog.getByLabel('한 번 더 입력').fill(PW);
    await dialog.getByRole('button', { name: '비밀번호 만들기' }).click();
    await win.locator('.lock-screen').waitFor();
    assert((await win.locator('.topbar').count()) === 0, 'app chrome still visible behind the lock');
    const text = await win.evaluate(() => document.body.innerText);
    assert(!text.includes('장보기') && !text.includes('우유'), 'memo text visible on the lock screen');
    await shot('03-lock');
  });

  await step('While locked, direct API calls are refused', async () => {
    const r = await raw('memo', 'list', {});
    assert(!r.ok && r.error.code === 'APP_LOCKED', `memo.list while locked: ${JSON.stringify(r).slice(0, 120)}`);
    const t = await raw('todo', 'create', { title: 'x' });
    assert(!t.ok && t.error.code === 'APP_LOCKED', 'todo.create allowed while locked');
    const s = await raw('settings', 'set', 'autoLockMinutes', 0);
    assert(!s.ok && s.error.code === 'APP_LOCKED', 'settings.set allowed while locked');
  });

  await step('Lock screen: wrong password is refused, right one opens; the last words were saved', async () => {
    await win.locator('#lock-password').fill('wrong-password');
    await win.locator('#lock-password').press('Enter');
    await win.locator('.lock-error').waitFor();
    await unlockWindow(PW);
    const [m] = await call('memo', 'list', { query: '장보기' });
    const detail = await call('memo', 'get', m.id);
    assert(detail.content.includes(LAST_WORDS), 'text typed just before Ctrl+L was lost');
  });

  await step('MEMO: secret memo is encrypted, hidden from search, opens with the password', async () => {
    await go('memo');
    await win.keyboard.press('Control+N');
    await win.getByLabel('제목').fill(SECRET_TITLE);
    await win.getByLabel('내용').fill(SECRET_BODY);
    await saved();
    await win.getByRole('button', { name: '비밀 메모로 잠그기' }).click();
    const dialog = win.getByRole('dialog', { name: '비밀 메모로 잠그기' });
    await dialog.getByLabel('비밀번호').fill(PW);
    await dialog.getByRole('button', { name: '잠그기' }).click();
    await win.locator('.memo-sheet .card-title', { hasText: '잠긴 메모' }).waitFor();
    assert((await call('memo', 'list', { query: 'top secret' })).length === 0, 'locked body found by search');
    assert((await call('memo', 'list', { query: SECRET_TITLE })).length === 0, 'locked title found by search');
    const listed = JSON.stringify((await call('memo', 'list', {})).find((m) => m.isLocked));
    assert(!listed.includes('top secret') && !listed.includes(SECRET_TITLE), 'list response leaks the secret');

    const open = await openSecret('wrong-password');
    await open.locator('.field-error').waitFor();
    await open.getByLabel('비밀번호').fill(PW);
    await open.getByRole('button', { name: '열기' }).click();
    await open.waitFor({ state: 'detached' });
    assert((await win.getByLabel('내용').inputValue()) === SECRET_BODY, 'secret body wrong after opening');
    await shot('04-secret-open');
    await win.getByRole('button', { name: '다시 잠그기' }).click();
    await win.locator('.memo-sheet .card-title', { hasText: '잠긴 메모' }).waitFor();
  });

  await step('Ctrl+L closes an open secret memo too', async () => {
    const open = await openSecret(PW);
    await open.waitFor({ state: 'detached' });
    await win.keyboard.press('Control+L');
    await win.locator('.lock-screen').waitFor();
    await unlockWindow(PW);
    const vault = await call('vault', 'status');
    assert(!vault.sessionOpen, `secret memo still open after the window lock: ${JSON.stringify(vault)}`);
  });

  await step('TODO: add, complete, edit in place, delete and undo', async () => {
    await go('todo');
    const add = win.getByLabel('할 일 추가', { exact: true });
    for (const title of ['분기 보고서 초안', '화분에 물 주기']) {
      await add.fill(title);
      await add.press('Enter');
      await win.locator('.todo-row', { hasText: title }).waitFor();
    }
    await win.getByRole('button', { name: '분기 보고서 초안 완료' }).click();
    await win.locator('.todo-row.is-done', { hasText: '분기 보고서 초안' }).waitFor();
    // Finished items move below a "완료" heading; the footer bar shows the share done.
    await win.locator('.todo-section', { hasText: '완료' }).waitFor();
    const order = await win.locator('.todo-row .row-title').allInnerTexts();
    assert(order[order.length - 1] === '분기 보고서 초안', `finished item not listed last: ${order}`);
    assert((await win.getByRole('progressbar').getAttribute('aria-valuenow')) === '50', 'progress bar is not at 50%');

    await win.getByRole('button', { name: '화분에 물 주기 고치기' }).click();
    const form = win.locator('.row-edit');
    await form.getByLabel('할 일').fill('화분에 물 주기 (베란다)');
    await form.getByRole('radio', { name: '중요' }).click();
    await form.getByLabel('카테고리').fill('생활');
    await form.getByRole('button', { name: '저장' }).click();
    await win.locator('.todo-row', { hasText: '화분에 물 주기 (베란다)' }).waitFor();
    const edited = (await call('todo', 'list', { status: 'all' })).find((t) => t.title.startsWith('화분'));
    assert(edited.priority === 'HIGH' && edited.category === '생활', 'inline edit not saved');

    await win.getByRole('button', { name: '화분에 물 주기 (베란다) 지우기' }).click();
    await toast('지웠습니다');
    await win.locator('.toast').getByRole('button', { name: '되돌리기' }).click();
    await win.locator('.todo-row', { hasText: '화분에 물 주기 (베란다)' }).waitFor();
    await win.getByRole('radio', { name: '완료' }).click();
    await win.locator('.todo-row', { hasText: '화분에 물 주기' }).waitFor({ state: 'detached' });
    await win.getByRole('radio', { name: '전체' }).click();
    await shot('05-todo');
  });

  await step('DIARY: write an entry with mood and tags (saved by itself)', async () => {
    await call('diary', 'create', { title: '비 오는 날', content: '하루 종일 비가 왔다.', mood: 'SAD', tags: ['날씨'], entryDate: ymd(-2) });
    await call('diary', 'create', { title: '전시회 다녀옴', content: '사진전을 봤다.', mood: 'EXCITED', tags: ['카페'], entryDate: ymd(-1) });
    await call('diary', 'create', { title: '평범한 하루', content: '별일 없었다.', mood: 'NORMAL', tags: [], entryDate: ymd(-3) });
    await go('diary');
    await win.getByRole('button', { name: '새 일기' }).first().click();
    await win.getByLabel('제목').fill('첫 번째 한글 일기');
    await win.locator('.mood-picker').getByRole('radio', { name: '행복' }).click();
    const tags = win.getByPlaceholder('태그 입력 후 Enter');
    await tags.fill('산책');
    await tags.press('Enter');
    await win.getByLabel('본문').fill('공원을 한 바퀴 걷고 카페에서 라떼를 마셨다.');
    await saved();
    const mine = (await call('diary', 'list', {})).find((d) => d.title === '첫 번째 한글 일기');
    assert(mine && mine.mood === 'HAPPY' && mine.tags.includes('산책') && mine.entryDate === ymd(0), 'diary not saved with mood/tags/date');
    await shot('06-diary');
  });

  await step('DIARY: export this entry as PDF (Korean font embedded)', async () => {
    const pdf = path.join(OUT, '첫일기.pdf');
    await stubSave(pdf);
    await win.getByRole('button', { name: '이 일기 내보내기' }).click();
    await win.getByRole('dialog', { name: '일기 내보내기' }).getByRole('button', { name: /^PDF/ }).click();
    await toast('일기 1편을');
    const buf = fs.readFileSync(pdf);
    assert(buf.subarray(0, 5).toString() === '%PDF-', 'not a PDF');
    assert(/Pretendard|Galmuri/.test(buf.toString('latin1')), 'Korean font not embedded in PDF');
  });

  await step('DIARY: export all entries as TXT (UTF-8 BOM, mood and tags)', async () => {
    const txt = path.join(OUT, 'all.txt');
    await stubSave(txt);
    await win.getByRole('button', { name: '내보내기', exact: true }).click();
    const dialog = win.getByRole('dialog', { name: '일기 내보내기' });
    await dialog.getByRole('radio', { name: '모든 일기' }).click();
    await dialog.getByRole('button', { name: /^TXT/ }).click();
    await toast('일기 4편을');
    const buf = fs.readFileSync(txt);
    assert(buf[0] === 0xef && buf[1] === 0xbb && buf[2] === 0xbf, 'TXT missing UTF-8 BOM');
    const s = buf.toString('utf8');
    for (const want of ['첫 번째 한글 일기', '전시회 다녀옴', 'HAPPY', '#산책', '#카페']) assert(s.includes(want), `TXT missing ${want}`);
  });

  await step('DIARY: pick entries and export them as PDF', async () => {
    const pdf = path.join(OUT, 'selected.pdf');
    await stubSave(pdf);
    await win.getByRole('button', { name: '골라서 내보내기' }).click();
    await win.getByLabel('비 오는 날 고르기').check();
    await win.getByLabel('전시회 다녀옴 고르기').check();
    await win.getByRole('button', { name: '내보내기', exact: true }).click();
    await win.getByRole('dialog', { name: '일기 내보내기' }).getByRole('button', { name: /^PDF/ }).click();
    await toast('일기 2편을');
    assert(fs.statSync(pdf).size > 2000, 'selected PDF too small');
  });

  await step('TRASH: a deleted memo can be brought back', async () => {
    await go('memo');
    await win.locator('.memo-row', { hasText: '장보기 목록' }).locator('.row-button').click();
    await win.getByRole('button', { name: '삭제' }).click();
    await toast('휴지통으로');
    await win.locator('.memo-row', { hasText: '장보기 목록' }).waitFor({ state: 'detached' });
    await go('trash');
    await win.locator('.trash-row', { hasText: '장보기 목록' }).getByRole('button', { name: '되살리기' }).click();
    await toast('되살렸습니다');
    await shot('07-trash');
    assert((await call('memo', 'list', { query: '장보기' })).length === 1, 'memo not restored');
  });

  await step('Tiny window: menu button, one pane at a time, back button saves', async () => {
    const min = await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].getMinimumSize());
    assert(min[0] <= 300 && min[1] <= 340, `minimum window size too large: ${min}`);
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(300, 340));
    await win.waitForFunction(() => innerWidth <= 700);
    await win.locator('.nav-menu > button').click();
    await win.getByRole('menuitem', { name: '메모' }).click();
    await win.locator('.memo-list-card').waitFor();
    assert(!(await win.locator('.memo-sheet').isVisible()), 'sheet shown beside the list in a tiny window');
    await win.locator('.memo-row', { hasText: '장보기 목록' }).locator('.row-button').click();
    await win.getByLabel('내용').waitFor();
    assert(!(await win.locator('.memo-list-card').isVisible()), 'list still shown with a memo open');
    await win.getByLabel('내용').fill('작은 창에서 고친 내용');
    await win.getByRole('button', { name: '목록으로' }).click();
    await win.locator('.memo-list-card').waitFor();
    assert((await call('memo', 'list', { query: '작은 창에서' })).length === 1, 'edit made in a tiny window was not saved by the back button');
    await shot('10-tiny-memo');
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(1040, 720));
    await win.waitForFunction(() => innerWidth >= 1000);
  });

  await step('Leaving the window locks it at once and keeps text typed just before; file dialogs do not lock', async () => {
    const mainWin = (event) => app.evaluate(({ BrowserWindow }, e) => BrowserWindow.getAllWindows()[0].emit(e), event);
    await go('settings');
    await win.getByRole('radio', { name: '바로 잠그기' }).click();
    await win.getByRole('radio', { name: '바로 잠그기', checked: true }).waitFor();
    assert((await call('settings', 'getAll')).lockOnLeave === true, 'setting not saved');

    await go('memo');
    await win.locator('.memo-row', { hasText: '장보기 목록' }).locator('.row-button').click();
    await win.getByLabel('내용').fill('창을 떠나기 직전에 쓴 글');
    await mainWin('blur'); // another window was clicked, well inside the autosave delay
    await win.locator('.lock-screen').waitFor({ timeout: 4000 });
    await unlockWindow(PW);
    assert((await call('memo', 'list', { query: '떠나기 직전' })).length === 1, 'text typed just before leaving was lost');

    await mainWin('minimize');
    await win.locator('.lock-screen').waitFor({ timeout: 4000 });
    await unlockWindow(PW);

    // A save dialog takes focus from the window; that must not lock it.
    await app.evaluate(({ dialog, BrowserWindow }) => {
      dialog.showSaveDialog = async () => {
        BrowserWindow.getAllWindows()[0].emit('blur');
        return { canceled: true };
      };
    });
    await go('settings');
    await win.getByRole('button', { name: '백업 만들기' }).click();
    await win.waitForTimeout(2200); // longer than the 1.5 s fallback lock
    assert((await win.locator('.lock-screen').count()) === 0, 'choosing a file locked the window');

    await win.getByRole('radio', { name: '잠그지 않기' }).click();
    await win.getByRole('radio', { name: '잠그지 않기', checked: true }).waitFor();
    await mainWin('blur');
    await win.waitForTimeout(2200);
    assert((await win.locator('.lock-screen').count()) === 0, 'locked although turned off');
    await shot('11-leave-lock-setting');
  });

  await step('SETTINGS: dark theme, password change', async () => {
    await go('settings');
    await win.getByRole('radio', { name: '어둡게' }).click();
    await win.waitForFunction(() => document.documentElement.dataset.theme === 'dark');
    await win.getByRole('button', { name: '비밀번호 바꾸기' }).click();
    await win.getByLabel('지금 비밀번호').fill(PW);
    await win.getByLabel('새 비밀번호').fill(NEW_PW);
    await win.getByLabel('한 번 더 입력').fill(NEW_PW);
    await win.getByRole('button', { name: '비밀번호 바꾸기' }).click();
    await toast('비밀번호를 바꿨습니다');
    await shot('08-settings');
  });

  const backupPath = path.join(OUT, 'backup.rpdb');
  await step('SETTINGS: backup, then restore replaces newer data', async () => {
    await stubSave(backupPath);
    await win.getByRole('button', { name: '백업 만들기' }).click();
    await toast('백업을 만들었습니다');
    assert(fs.statSync(backupPath).size > 4096, 'backup file too small');
    await call('memo', 'create', { title: '복원하면 사라질 메모', content: '임시' });
    await stubOpen(backupPath);
    await win.getByRole('button', { name: '백업에서 복원' }).click();
    await win.getByRole('dialog', { name: '백업에서 복원' }).waitFor();
    await win.getByRole('button', { name: '이 백업으로 복원' }).click();
    await win.waitForSelector('.app', { timeout: 20000 });
    await toast('백업을 복원했습니다');
    const titles = (await call('memo', 'list', {})).map((m) => m.title);
    assert(!titles.includes('복원하면 사라질 메모'), 'restore did not replace data');
    assert(titles.includes('장보기 목록'), 'restored data missing');
  });

  await step('Restart while locked opens on the lock screen; theme and new password persist', async () => {
    await win.keyboard.press('Control+L');
    await win.locator('.lock-screen').waitFor();
    await app.close();
    await launch();
    await win.locator('.lock-screen').waitFor();
    assert((await win.locator('.topbar').count()) === 0, 'restart skipped the lock screen');
    const r = await raw('memo', 'list', {});
    assert(!r.ok && r.error.code === 'APP_LOCKED', 'API open after restart while locked');
    await shot('09-lock-after-restart');
    await unlockWindow(NEW_PW);
    assert((await win.evaluate(() => document.documentElement.dataset.theme)) === 'dark', 'theme not kept');
    await go('memo');
    const open = await openSecret(NEW_PW);
    await open.waitFor({ state: 'detached' });
    assert((await win.getByLabel('내용').inputValue()) === SECRET_BODY, 'secret memo did not open with the new password');
  });

  await step('Database file holds no plaintext of the secret memo or passwords', async () => {
    await app.close();
    app = null;
    const dir = path.join(USER_DATA, 'data');
    const blob = fs
      .readdirSync(dir)
      .filter((f) => f.startsWith('retro-desktop.db'))
      .map((f) => fs.readFileSync(path.join(dir, f)))
      .reduce((a, b) => Buffer.concat([a, b]), Buffer.alloc(0));
    assert(blob.length > 0, 'db not found');
    assert(!blob.includes(Buffer.from('top secret content 42')), 'secret body stored in plaintext');
    assert(!blob.includes(Buffer.from(SECRET_TITLE)), 'secret title stored in plaintext');
    assert(!blob.includes(Buffer.from(PW)) && !blob.includes(Buffer.from(NEW_PW)), 'password stored in plaintext');
    for (const f of fs.readdirSync(OUT)) fs.copyFileSync(path.join(OUT, f), path.join(ART, f));
  });
} finally {
  if (app) await app.close().catch(() => {});
}

const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} passed. Screenshots: ${ART}`);
console.log(`Test data folder: ${USER_DATA}`);
process.exit(failed.length ? 1 : 0);
