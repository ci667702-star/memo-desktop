# RETRO PERSONAL DESKTOP — Design (approved 2026-12-11)

## Intent
A Windows desktop app the user installs for themself: a retro "secret hideout" diary that keeps memos,
todos and diary entries locally in SQLite. Locked memos are genuinely encrypted, diaries export to
TXT/PDF, and nothing in the UI is a mock — every control hits the real database.

## Goals / non-goals / anti-goals
- Goals: everything in the pasted spec (HOME, MEMO + lock/encryption, TODO, DIARY + TXT/PDF export,
  ARCHIVE + trash, SETTINGS + backup/restore), installable `.exe`, Korean renders everywhere.
- Non-goals: sync, multi-user, cloud, auto-update server (the structure only *allows* updates:
  data in `userData`, versioned migrations).
- Anti-goals: SaaS-dashboard look, purple gradients, glassmorphism, childish UI, fake buttons,
  mock data, plaintext secrets in DB / logs / IPC responses.

## Constraints
- JavaScript (no TypeScript), Electron + React + Vite, CSS, SQLite, electron-builder, Win 10/11.
- `contextIsolation: true`, `nodeIntegration: false`, sandboxed preload; DB only in the main process.
- Data in `app.getPath('userData')`. No C++ toolchain on the machine.
- The two reference images were not received; design follows the written description
  (electric-blue field + white pixel character; B/W photocopy, retro type, indie poster).

## Approaches considered
| Area | Picked | Rejected and why |
|---|---|---|
| SQLite driver | better-sqlite3 13 (N-API, ships `win32-x64` prebuild, `gypfile:false`) | `node:sqlite` (not reliably exposed in Electron); sql.js (whole-DB rewrites, no WAL) |
| PDF | Electron `webContents.printToPDF` on a hidden window, fonts embedded | pdfkit (manual layout, CJK subset fonts are fiddly) |
| Lock crypto | Envelope: random DEK wrapped by scrypt-derived KEK, AES-256-GCM | Encrypting each memo directly with the password key (password change = re-encrypt all) |
| Routing | In-app state + sidebar | react-router (unneeded for six fixed pages) |

## Decisions
- **Vault**: one app password. Verifier = scrypt(pw, verifier_salt); KEK = scrypt(pw, kdf_salt);
  DEK random 32 B, stored wrapped (GCM). Password change re-wraps the DEK only.
- **Lock vs encryption** are separate: `is_locked` + session-unlock set is *access*; encrypted columns +
  DEK in memory is *storage*. A locked memo's `title`/`content` columns are NULL; ciphertext lives in
  `encrypted_title`/`encrypted_content` (AAD binds memo id + field). The DEK is held in main-process
  memory only while at least one locked memo is session-unlocked; auto-lock after N idle minutes,
  `LOCK ALL`, and app quit wipe it. Every open of a locked memo asks for the password.
- Locked memos never return title/content/ciphertext in list, search, archive or trash IPC payloads;
  search skips them. Logs never include payloads.
- **Trash**: soft delete (`deleted_at`) on memos/todos/diaries; purge after retention (default 30 days,
  configurable) at startup and every 6 h.
- **Migrations**: ordered JS modules, `PRAGMA user_version`; DB file copied to `backups/` before upgrading
  an existing DB.
- **Backup/restore**: `db.backup()` to a user-chosen `.rpdb` (SQLite) file; restore validates
  (integrity, tables, version ≤ app), saves an automatic safety copy, swaps the file, re-migrates.
- **Fonts**: Galmuri (Korean pixel, OFL) for UI/headings, Pretendard (OFL) for long text; vendored in
  `assets/fonts`, used by the renderer and embedded into PDFs.
- **Look**: blue pixel sidebar with mascot; paper/photocopy work area; per-page personality —
  HOME retro desktop widgets, MEMO index cards with redacted "CLASSIFIED" locked cards, TODO stamp cards,
  DIARY notebook + mood calendar, ARCHIVE directory listing + RECYCLE BIN, SETTINGS "SYSTEM SETUP".
  Themes ELECTRIC / XEROX / NIGHT, accent colors, font size S/M/L.

## Left to the builder
Pixel sprites, copy, exact spacing, shortcut set beyond the spec list, test granularity.
