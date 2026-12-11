# Retro Personal Desktop Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Installable Windows Electron app (memo/todo/diary/archive/settings) backed by SQLite, with encrypted locked memos and TXT/PDF diary export.

**Architecture:** Main process owns SQLite (better-sqlite3), crypto, export and backup; it exposes validated `ipcMain.handle` channels returning `{ok,data}|{ok:false,error}`. A sandboxed preload exposes `window.retro`. The React (Vite) renderer only talks through that bridge.

**Tech Stack:** Electron 45, React 19, Vite 8, better-sqlite3 13, electron-builder 26 (NSIS), node:test, playwright-core (E2E).

**Spec:** `docs/superpowers/specs/2026-12-11-retro-personal-desktop-design.md` + the user's pasted request.

## Global Constraints
- JavaScript only; CommonJS in `electron/`, ESM JSX in `src/`.
- `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`.
- Colors: `#1111FF`, `#0808C8`, `#FFFFFF`, `#111111`, `#E5E5E5`.
- Priorities `HIGH|NORMAL|LOW`; moods `HAPPY|NORMAL|SAD|ANGRY|EXCITED|TIRED`.
- Data path: `app.getPath('userData')` (override `RPD_USER_DATA_DIR` for tests only).
- Scripts: `npm run dev`, `npm run build`, `npm run dist`, `npm test`, `npm run test:e2e`.
- electron-builder `npmRebuild: false` (N-API prebuild; no compiler on the machine).

## Review Focus
1. Locked memo text leaking through list/search/archive/trash/get payloads or DB plaintext columns → must never appear (tests in Task 3, 6).
2. Wrong password / password change → wrong pw rejected, old memos still decrypt after change (Task 3).
3. Korean text + special filename chars in export (`/:*?"<>|`) → sanitized names, Korean intact in TXT/PDF (Task 5, E2E).
4. Restoring an invalid/newer/corrupt backup → rejected with message, current data untouched (Task 6).
5. App restart → data and lock state persist; migrations don't re-run or lose data (Task 2, 3).

---

### Task 1: Scaffold (replace CRA starter)
**Files:** `package.json`, `vite.config.mjs`, `index.html`, `src/main.jsx`, `src/App.jsx`, `electron/main.js`, `electron/preload.js`, `.gitignore`; delete CRA `src/*`, `public/*`.
- [ ] Remove CRA files and node_modules; install deps listed in Tech Stack + `concurrently wait-on cross-env galmuri pretendard`.
- [ ] Vendor fonts to `assets/fonts/` (Galmuri11, Galmuri11-Bold, GalmuriMono11, Galmuri9, Pretendard Regular/SemiBold + OFL texts).
- [ ] `npm run build` succeeds; `electron .` opens window loading `dist/index.html`.

### Task 2: Database core
**Files:** `electron/database/{db.js,migrate.js,migrations/index.js,migrations/001_initial.js}`, `electron/errors.js`, `electron/services/validate.js`, `tests/migrations.test.js`.
**Produces:** `openDatabase(file,{migrations,backupDir}) -> Database`, `runMigrations(db,migrations,{dbPath,backupDir}) -> {from,to,backupPath}`, `LATEST_SCHEMA_VERSION`, `AppError(code,message)`.
- [ ] Tests: fresh DB → `user_version === LATEST`; reopen doesn't re-run; upgrading a v1 DB with data writes a pre-migration backup and keeps rows.
- [ ] Implement; tables `memos, todos, diaries, settings, vault` (+ `deleted_at`, `entry_date`, `is_favorite`).

### Task 3: Crypto, vault, memo service
**Files:** `electron/services/{encryption.service.js,vault.service.js,memo.service.js}`, `electron/database/repositories/{memo.repo.js,vault.repo.js}`, `tests/{encryption,vault,memo}.test.js`.
**Produces:** `encrypt(key,text,aad)->"v1:iv:tag:ct"`, `decrypt(key,payload,aad)`, vault `{status,setup,changePassword,unwrap,openSession,closeSession,lockAll,getSessionKey}`, memo service `{list,get,create,update,setFavorite,lock,removeLock,unlock,relock,remove,categories,recent}`.
- [ ] Tests: tamper/AAD mismatch throws; wrong pw → `BAD_PASSWORD`; change pw keeps old ciphertext readable; locked row has NULL title/content and ciphertext lacking plaintext; list/search DTO has no title/content for locked; `get` locked w/o session → `LOCKED`; survives DB reopen.

### Task 4: Todo + diary repositories
**Files:** `electron/database/repositories/{todo.repo.js,diary.repo.js}`, `tests/{todo,diary}.test.js`.
- [ ] Tests: CRUD; toggle sets/clears `completed_at`; filters `all|active|done|today|date`; stats; invalid priority/mood/date → `VALIDATION`; diary tags normalized (trim, dedupe, ≤10); search title/content/tags; date filter by `entry_date`.

### Task 5: Export
**Files:** `electron/services/export.service.js`, `tests/export.test.js`.
**Produces:** `buildTxt(diaries)`, `buildPdfHtml(diaries,fonts)`, `defaultExportName({scope,format,diaries,now})`, `renderPdf(html,dest)`.
- [ ] Tests: TXT has title/date/mood/tags/body, CRLF + BOM; names sanitized; HTML escapes `<script>`.

### Task 6: Archive, trash, settings, backup
**Files:** `electron/database/repositories/{archive.repo.js,trash.repo.js,settings.repo.js}`, `electron/services/backup.service.js`, `tests/{archive,trash,backup,settings}.test.js`.
- [ ] Tests: archive sorted desc, locked memo item has `title:null`, query excludes locked; trash restore/purge/expire; settings whitelist + defaults; backup round-trip, invalid/newer file rejected, safety copy written.

### Task 7: IPC + preload + main wiring
**Files:** `electron/ipc/*.ipc.js`, `electron/ipc/handle.js`, `electron/main.js`, `electron/preload.js`, `electron/logger.js`, `electron/context.js`.
- [ ] Sender check, payload validation, error envelope; single instance; window 1280×820 min 1024×680; dev/prod load; CSP on build; auto trash purge; vault auto-lock event.

### Task 8: Renderer design system + pages
**Files:** `src/styles/*`, `src/components/*`, `src/pages/*`, `src/hooks/*`, `src/services/api.js`, `src/assets/{sprites.js,quotes.js}`.
- [ ] All six pages wired to real IPC; modals, confirm, toasts, empty states, shortcuts (Ctrl+1–6, Ctrl+N, Ctrl+S, Ctrl+F, Ctrl+L, Esc, F1).

### Task 9: E2E + packaging + README
**Files:** `tests/e2e/smoke.mjs`, `scripts/make-icon.js`, `build/icon.ico`, `README.md`.
- [ ] E2E: create/lock/unlock memo, todo toggle, diary + TXT/PDF export (dialog stubbed), backup/restore, restart persistence; screenshots reviewed.
- [ ] `npm run dist` produces `release/RetroPersonalDesktop-Setup-1.0.0.exe`.
