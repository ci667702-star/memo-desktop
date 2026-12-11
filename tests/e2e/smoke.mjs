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
  await win.waitForSelector('.app', { timeout: 20000 });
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

const go = async (word) => {
  await win.locator('.ladder-item', { hasText: word }).click();
  await win.waitForSelector(`.stage-${word.toLowerCase()}`);
  await win.waitForTimeout(350); // page-in animation
};
const toast = (text) => win.locator('.toast', { hasText: text }).first().waitFor({ timeout: 8000 });
const call = (ns, method, ...args) =>
  win.evaluate(
    async ([n, m, a]) => {
      const r = await window.retro[n][m](...a);
      if (!r.ok) throw new Error(`${n}.${m}: ${r.error.code} ${r.error.message}`);
      return r.data;
    },
    [ns, method, args]
  );

function ymd(offsetDays) {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

try {
  await launch();

  await step('HOME renders with real (empty) data', async () => {
    await win.getByText('오늘의 할 일').first().waitFor();
    await win.getByText('아직 메모가 없어요.').waitFor();
    assert(await win.locator('.hero-clock').isVisible(), 'clock missing');
    await shot('01-home-empty');
  });

  await step('MEMO: create, list and search a normal memo', async () => {
    await go('Memo');
    await win.getByRole('button', { name: '새 메모' }).click();
    await win.getByLabel('제목').fill('장보기 목록');
    await win.getByLabel('내용').fill('우유, 달걀, 식빵\n토요일 오전에 다녀오기');
    await win.getByRole('button', { name: '저장', exact: true }).click();
    await toast('메모를 저장했습니다.');
    await win.locator('.memo-card', { hasText: '장보기 목록' }).waitFor();
    await win.getByLabel('메모 검색').fill('달걀');
    await win.waitForTimeout(400);
    assert((await win.locator('.memo-card').count()) === 1, 'search should find the memo by content');
    await win.getByLabel('메모 검색').fill('');
  });

  await step('MEMO: save a new memo as locked (first password setup)', async () => {
    await win.getByRole('button', { name: '새 메모' }).click();
    await win.getByLabel('제목').fill(SECRET_TITLE);
    await win.getByLabel('내용').fill(SECRET_BODY);
    await win.getByText('잠금 메모로 저장').click();
    await win.getByRole('button', { name: '저장', exact: true }).click();
    await win.getByText('메모 잠금 비밀번호 만들기').waitFor();
    await shot('02-vault-setup');
    await win.getByLabel('새 비밀번호').fill(PW);
    await win.getByLabel('한 번 더 입력').fill(PW);
    await win.getByRole('button', { name: '비밀번호 만들기' }).click();
    await win.getByRole('dialog', { name: '비밀 메모로 저장' }).waitFor();
    await win.getByLabel('비밀번호').fill(PW);
    await win.getByRole('button', { name: '잠그고 저장' }).click();
    await toast('비밀 메모를 암호화해서 저장했습니다.');
    const locked = win.locator('.memo-card.is-locked');
    await locked.waitFor();
    const listText = await win.locator('.memo-list').innerText();
    assert(!listText.includes(SECRET_TITLE), 'locked title leaked into the list');
    await shot('03-memo-locked-card');
  });

  await step('MEMO: locked memo never appears in search', async () => {
    await win.getByLabel('메모 검색').fill('금고');
    await win.waitForTimeout(400);
    assert((await win.locator('.memo-card').count()) === 0, 'search exposed a locked memo');
    const ipc = await call('memo', 'list', { query: '금고' });
    assert(ipc.length === 0, 'IPC search returned a locked memo');
    const all = await call('memo', 'list', {});
    assert(!JSON.stringify(all).includes('금고'), 'IPC list leaked locked title/content');
    await win.getByLabel('메모 검색').fill('');
    await win.waitForTimeout(300);
  });

  await step('MEMO: wrong password is rejected, right one unlocks, relock hides again', async () => {
    await win.locator('.memo-card.is-locked .memo-card-main').click();
    await win.getByLabel('비밀번호').fill('wrong-password');
    await win.getByRole('button', { name: '열기' }).click();
    await win.locator('.modal .field-error').waitFor();
    await shot('04-memo-unlock-wrong');
    await win.getByLabel('비밀번호').fill(PW);
    await win.getByRole('button', { name: '열기' }).click();
    await win.locator('.sheet-secret').waitFor();
    assert((await win.getByLabel('내용').inputValue()) === SECRET_BODY, 'decrypted content mismatch');
    await shot('05-memo-unlocked-editor');
    await win.getByRole('button', { name: '다시 잠그기' }).click();
    await toast('메모를 다시 잠갔습니다.');
    assert(!(await win.locator('.sheet-secret').count()), 'editor still open after relock');
    const r = await win.evaluate(async (id) => window.retro.memo.get(id), (await call('memo', 'list', {})).find((m) => m.isLocked).id);
    assert(!r.ok && r.error.code === 'LOCKED', 'memo.get should refuse a relocked memo');
  });

  await step('TODO: add, complete with animation, view by state', async () => {
    await call('todo', 'create', { title: '분기 보고서 초안', dueDate: ymd(0), priority: 'HIGH', category: '업무' });
    await call('todo', 'create', { title: '화분에 물 주기', dueDate: ymd(1), priority: 'LOW', category: '생활' });
    await call('todo', 'create', { title: '도서관 책 반납', dueDate: ymd(-1), priority: 'NORMAL', category: '생활' });
    await go('Todo');
    await win.getByLabel('새 할 일').fill('치과 예약 전화');
    await win.getByLabel('새 할 일').press('Enter');
    await toast('할 일을 추가했습니다.');
    const card = win.locator('.todo-card', { hasText: '분기 보고서 초안' });
    await card.locator('.todo-check').click();
    await win.waitForTimeout(150);
    await shot('06-todo-stamp-anim');
    await win.waitForTimeout(800);
    assert(await win.locator('.todo-card.is-done', { hasText: '분기 보고서 초안' }).count(), 'todo not shown as done');
    await shot('07-todo');
    await win.getByRole('radio', { name: '완료' }).click();
    await win.waitForTimeout(300);
    assert((await win.locator('.todo-card').count()) === 1, 'done filter should show one todo');
    await win.getByRole('radio', { name: '전체' }).click();
    const stats = await call('todo', 'stats', ymd(0));
    assert(stats.todayDone === 1, `todayDone should be 1, got ${stats.todayDone}`);
  });

  await step('DIARY: write an entry with mood and tags', async () => {
    const seeds = [
      [-1, '비 오는 날', 'SAD', ['날씨'], '하루 종일 비가 왔다. 창가에서 음악을 들었다.'],
      [-3, '전시회 다녀옴', 'EXCITED', ['전시', '주말'], '오랜만에 미술관. 판화 작품이 좋았다.'],
      [-6, '야근', 'TIRED', ['회사'], '늦게까지 일했다.'],
    ];
    for (const [off, title, mood, tags, content] of seeds) await call('diary', 'create', { entryDate: ymd(off), title, mood, tags, content });
    await go('Diary');
    await win.getByRole('button', { name: '일기 쓰기' }).click();
    const dlg = win.getByRole('dialog', { name: '새 일기' });
    await dlg.waitFor();
    await dlg.getByLabel('제목').fill('첫 번째 한글 일기');
    await dlg.getByRole('radio', { name: /HAPPY/ }).click();
    const tagInput = dlg.locator('.tag-input input');
    await tagInput.fill('산책');
    await tagInput.press('Enter');
    await tagInput.fill('카페');
    await tagInput.press('Enter');
    await dlg.getByLabel('본문').fill('오늘은 공원을 한 바퀴 걷고 동네 카페에서 라떼를 마셨다.\n돌아오는 길에 노을이 예뻤다. 한글이 PDF에서도 깨지지 않는지 확인!');
    await shot('08-diary-editor');
    await dlg.getByRole('button', { name: '일기 저장' }).click();
    await toast('일기를 저장했습니다.');
    await win.getByRole('dialog').getByText('첫 번째 한글 일기').waitFor();
    await shot('09-diary-reader');
  });

  await step('DIARY: export single entry as PDF (Korean font embedded)', async () => {
    const pdf = path.join(OUT, '첫일기.pdf');
    await stubSave(pdf);
    await win.getByRole('dialog').getByRole('button', { name: '내보내기', exact: true }).click();
    await win.getByRole('button', { name: /^PDF/ }).click();
    await toast('파일로 내보냈습니다');
    const buf = fs.readFileSync(pdf);
    assert(buf.subarray(0, 5).toString() === '%PDF-', 'not a PDF');
    assert(/Pretendard|Galmuri/.test(buf.toString('latin1')), 'Korean font not embedded in PDF');
    await win.keyboard.press('Escape');
  });

  await step('DIARY: export all entries as TXT (UTF-8 BOM, mood and tags)', async () => {
    const txt = path.join(OUT, 'all.txt');
    await stubSave(txt);
    await win.getByRole('button', { name: '전체 내보내기' }).click();
    await win.getByRole('button', { name: /^TXT/ }).click();
    await toast('일기 4편을');
    const buf = fs.readFileSync(txt);
    assert(buf[0] === 0xef && buf[1] === 0xbb && buf[2] === 0xbf, 'TXT missing UTF-8 BOM');
    const s = buf.toString('utf8');
    for (const want of ['첫 번째 한글 일기', '전시회 다녀옴', 'HAPPY', '#산책', '#카페']) assert(s.includes(want), `TXT missing ${want}`);
  });

  await step('DIARY: multi-select export as PDF', async () => {
    const pdf = path.join(OUT, 'selected.pdf');
    await stubSave(pdf);
    await win.getByRole('button', { name: '여러 개 골라 내보내기' }).click();
    await win.locator('.diary-row', { hasText: '비 오는 날' }).locator('input[type=checkbox]').check();
    await win.locator('.diary-row', { hasText: '전시회 다녀옴' }).locator('input[type=checkbox]').check();
    await shot('10-diary-select');
    await win.getByRole('button', { name: '선택 내보내기' }).click();
    await win.getByRole('button', { name: /^PDF/ }).click();
    await toast('일기 2편을');
    assert(fs.statSync(pdf).size > 2000, 'selected PDF too small');
    await shot('11-diary');
  });

  await step('ARCHIVE: records by date, trash restore', async () => {
    await call('memo', 'remove', (await call('memo', 'list', {})).find((m) => m.title === '장보기 목록').id);
    await go('Archive');
    await win.locator('.dir-item', { hasText: '첫 번째 한글 일기' }).waitFor();
    await win.locator('.dir-item', { hasText: '분기 보고서 초안' }).waitFor();
    const text = await win.locator('.dir').innerText();
    assert(!text.includes(SECRET_TITLE), 'archive leaked locked title');
    assert(!text.includes('장보기 목록'), 'deleted memo should not be in records');
    await shot('12-archive');
    await win.getByRole('tab', { name: /휴지통/ }).click();
    await win.locator('.trash-row', { hasText: '장보기 목록' }).waitFor();
    await shot('13-trash');
    await win.locator('.trash-row', { hasText: '장보기 목록' }).getByRole('button', { name: '되살리기' }).click();
    await toast('되살렸습니다');
  });

  await step('SETTINGS: themes, password change', async () => {
    await go('Settings');
    await shot('14-settings');
    await win.getByRole('radio', { name: /제록스/ }).click();
    await win.waitForTimeout(250);
    assert((await win.evaluate(() => document.documentElement.dataset.theme)) === 'xerox', 'theme not applied');
    await go('Home');
    await shot('15-home-xerox');
    await go('Settings');
    await win.getByRole('radio', { name: /나이트/ }).click();
    await go('Memo');
    await shot('16-memo-night');
    await go('Settings');
    await win.getByRole('radio', { name: /일렉트릭/ }).click();
    await win.getByLabel('지금 비밀번호').fill('nope-nope');
    await win.getByLabel('새 비밀번호').fill('new-pass-5678');
    await win.getByLabel('한 번 더 입력').fill('new-pass-5678');
    await win.getByRole('button', { name: '비밀번호 바꾸기' }).click();
    await win.locator('.password-panel .field-error').waitFor();
    await win.getByLabel('지금 비밀번호').fill(PW);
    await win.getByRole('button', { name: '비밀번호 바꾸기' }).click();
    await toast('비밀번호를 바꿨습니다.');
  });

  const backupPath = path.join(OUT, 'backup.rpdb');
  await step('SETTINGS: backup, then restore replaces newer data', async () => {
    await stubSave(backupPath);
    await win.getByRole('button', { name: '백업 파일 만들기' }).click();
    await toast('백업을 만들었습니다');
    assert(fs.statSync(backupPath).size > 4096, 'backup file too small');
    await call('memo', 'create', { title: '복원하면 사라질 메모', content: '임시' });
    await stubOpen(backupPath);
    await win.getByRole('button', { name: '백업에서 복원' }).click();
    await win.getByRole('dialog', { name: '백업에서 복원' }).waitFor();
    await shot('17-restore-confirm');
    await win.getByRole('button', { name: '이 백업으로 복원' }).click();
    await win.waitForSelector('.app', { timeout: 20000 });
    await toast('백업을 복원했습니다');
    const titles = (await call('memo', 'list', {})).map((m) => m.title);
    assert(!titles.includes('복원하면 사라질 메모'), 'restore did not replace data');
    assert(titles.includes('장보기 목록'), 'restored data missing');
  });

  await step('Locked memo opens with the changed password after restart; theme persists', async () => {
    await app.close();
    await launch();
    assert((await win.evaluate(() => document.documentElement.dataset.theme)) === 'electric', 'theme not persisted');
    await go('Memo');
    await win.locator('.memo-card.is-locked .memo-card-main').click();
    await win.getByLabel('비밀번호').fill('new-pass-5678');
    await win.getByRole('button', { name: '열기' }).click();
    await win.locator('.sheet-secret').waitFor();
    assert((await win.getByLabel('내용').inputValue()) === SECRET_BODY, 'content lost across restart');
    await go('Home');
    await shot('18-home-filled');
  });

  await step('Closing the window with an unsaved memo asks first and keeps the window', async () => {
    await app.evaluate(({ dialog }) => {
      globalThis.__unloadAsked = 0;
      dialog.showMessageBoxSync = () => {
        globalThis.__unloadAsked++;
        return 1; // "취소": keep editing
      };
    });
    await go('Memo');
    await win.getByRole('button', { name: '새 메모' }).click();
    await win.getByLabel('내용').fill('아직 저장하지 않은 문장');
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].close());
    await win.waitForTimeout(700);
    assert((await app.evaluate(() => globalThis.__unloadAsked)) === 1, 'window closed without asking about unsaved text');
    assert(!win.isClosed(), 'window closed and dropped the unsaved memo');
    // discard the draft so the app can close normally in the next step
    await win.getByRole('button', { name: '닫기', exact: true }).click();
    await win.getByRole('button', { name: '저장하지 않고 이동' }).click();
    await win.locator('.sheet-empty').waitFor();
  });

  await step('Database file holds no plaintext of the locked memo', async () => {
    await app.close();
    app = null;
    const dir = path.join(USER_DATA, 'data');
    const blob = fs
      .readdirSync(dir)
      .filter((f) => f.startsWith('retro-desktop.db'))
      .map((f) => fs.readFileSync(path.join(dir, f)))
      .reduce((a, b) => Buffer.concat([a, b]), Buffer.alloc(0));
    assert(blob.length > 0, 'db not found');
    assert(!blob.includes(Buffer.from('top secret content 42')), 'locked body stored in plaintext');
    assert(!blob.includes(Buffer.from(SECRET_TITLE)), 'locked title stored in plaintext');
    assert(!blob.includes(Buffer.from(PW)) && !blob.includes(Buffer.from('new-pass-5678')), 'password stored in plaintext');
    for (const f of fs.readdirSync(OUT)) fs.copyFileSync(path.join(OUT, f), path.join(ART, f));
  });
} finally {
  if (app) await app.close().catch(() => {});
}

const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} passed. Screenshots: ${ART}`);
console.log(`Test data folder: ${USER_DATA}`);
process.exit(failed.length ? 1 : 0);
