# 단순 카드 리디자인 + 창 전체 잠금 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 창 전체 잠금(Ctrl+L)을 메인 프로세스에서 강제하고, 렌더러 전체를 참고 그림 스타일(크림 카드·검은 테두리·파스텔 책상)로 다시 만들며, 메모·일기를 자동 저장으로 바꾼다.

**Architecture:** 새 `applock.service`가 잠금 상태·시도 제한·자동 잠금 타이머를 갖고 설정 테이블 내부 키에 상태를 저장한다. `createHandle`이 잠긴 동안 허용 목록 밖 채널을 `APP_LOCKED`로 거절한다. 렌더러는 `App`이 잠금 상태를 들고 잠기면 페이지를 언마운트하고 `LockScreen`만 그린다. 스타일은 기존 CSS 5개를 새 토큰·컴포넌트 CSS로 교체한다.

**Tech Stack:** Electron 45, React 19, Vite 8, better-sqlite3, node:test, playwright-core `_electron`.

**Spec:** `docs/superpowers/specs/2026-12-11-simple-redesign-design.md`

## Global Constraints
- JavaScript only. contextIsolation on, nodeIntegration off, DB 접근은 메인 프로세스만.
- 창 잠금 비밀번호 = 기존 vault 비밀번호. 평문 저장·로그 금지.
- 잠긴 동안 허용 채널: `app:status`, `app:unlock`, `app:touch`, `settings:getAll` — 그 밖은 `{ ok:false, error:{ code:'APP_LOCKED' } }`.
- 5회 연속 실패 → 30초 차단 (메인).
- 자동 저장 지연 600ms. 화면 이동·메모 전환·잠금 전 flush.
- 설정: `theme ∈ {light,dark}` (electric/xerox→light, night→dark), `accent ∈ {peach,mint,sky,lavender}` (그 외→peach).
- 색: 책상 피치 `#F6CAB0`, 카드 `#FAF3E6`, 입력 `#F1E7D3`, 잉크 `#111`, 중요도 점 빨강 `#F27C7C`/노랑 `#F7D27A`/초록 `#8FD6A0`.
- 글꼴 Pretendard만. 픽셀 글꼴·캐릭터·하프톤 제거 (PDF 내보내기 템플릿은 이번 범위 밖).
- 알림은 실패·되돌리기·내보내기 완료(폴더 열기)만.

## Review Focus
1. Ctrl+L을 입력 후 0.6초 안에 누름 → 방금 친 글자도 저장돼 있어야 한다 (flush 후 lock).
2. 비밀 메모가 열린 채 창 잠금 → 세션이 닫히고, 해제 후 그 메모는 다시 비밀번호를 요구해야 한다; 대기 중 자동 저장이 평문으로 쓰이면 안 된다.
3. 비밀번호가 없는 상태에서 Ctrl+L → 막다른 화면이 아니라 비밀번호 만들기로 이어져야 한다.
4. 잠긴 동안 렌더러가 `memo:list` 등을 직접 호출 → 거절돼야 한다.
5. 잠긴 채 앱 종료·재실행 → 잠금 화면부터.

---

### Task 1: 창 잠금 서비스 + IPC 게이트

**Files:**
- Create: `electron/services/applock.service.js`, `electron/ipc/app.ipc.js`, `tests/applock.test.js`
- Modify: `electron/errors.js` (`APP_LOCKED`, `TOO_MANY_TRIES`), `electron/ipc/handle.js`, `electron/context.js`, `electron/main.js`, `electron/preload.js`, `electron/ipc/settings.ipc.js`, `tests/ipc` 없음 → handle 게이트 테스트는 `tests/applock.test.js`에 `createHandle`를 가짜 ipcMain으로 검증

**Interfaces:**
- Produces: `createAppLock({ settings, vault, autoLockMs, onLocked, now=Date.now, maxTries=5, cooldownMs=30000 })` →
  `{ status(): {locked, hasPassword, retryAfterMs, autoLockMinutes}, lock(reason='manual'), async unlock(password), touch(), setAutoLockMinutes(m), isLocked() }`
  - `lock` 비밀번호 없으면 `VAULT_NOT_SET`. 상태를 `settings.setInternal('appLocked', true)`로 저장, `vault.lockAll()`, `onLocked(reason)`.
  - `unlock` 틀리면 `BAD_PASSWORD`, 차단 중이면 `TOO_MANY_TRIES`(메시지에 남은 초).
- Produces: `createHandle({ logger, isTrustedSender, isLocked = () => false, allowWhileLocked = new Set() })`.
- Produces IPC: `app:status`, `app:lock`, `app:unlock`, `app:touch`; 이벤트 `app:locked` (preload EVENTS에 추가, `vault:locked` 제거).
- `ctx.appLock` (ctx.open에서 재생성, vault 자동 잠금은 0으로 끔).

- [ ] 테스트 작성: 잠금 상태 저장·재생성 후 유지 / lock 시 vault 세션 닫힘 / 비밀번호 없으면 lock 거절 / 5회 실패 후 TOO_MANY_TRIES, now+30s 후 다시 시도 가능 / 자동 잠금 타이머(autoLockMs 40ms)·touch로 연기 / 비밀번호 없으면 자동 잠금 안 함 / handle 게이트: 잠긴 동안 `memo:list` → APP_LOCKED, `app:status` 허용.
- [ ] 실행 → 실패 확인 (`node --test tests/applock.test.js`, 모듈 없음).
- [ ] 구현 + main/preload/context/settings.ipc 연결 (`autoLockMinutes` → `ctx.appLock.setAutoLockMinutes`, `before-input-event` keyDown → `ctx.appLock.touch()`).
- [ ] `npm test` 전부 통과.
- [ ] 커밋 `feat: lock the whole window from the main process`.

### Task 2: 설정 값 전환

**Files:** Modify `electron/database/repositories/settings.repo.js`, `tests/settings.test.js`
- [ ] 테스트: 저장된 `electric`→`light`, `night`→`dark`, `blue`→`peach`; `set('accent','mint')` 허용, `set('accent','blue')` 거절; 기본값 `light`/`peach`.
- [ ] 실패 확인 → 구현(RULES 읽기 시 정규화) → `npm test` → 커밋.

### Task 3: 렌더러 기반 — 스타일·틀·잠금 화면·자동 저장

**Files:**
- Replace: `src/styles/tokens.css`, `base.css`, `layout.css`, `components.css`, `pages.css` (픽셀/레트로 규칙 삭제), `src/styles/fonts.css` (Pretendard만)
- Create: `src/components/Icon.jsx` (SVG 아이콘), `src/components/Card.jsx` (`Card({title, dots=true, head, children, className})`), `src/components/LockScreen.jsx`, `src/hooks/useAutosave.js`
- Replace: `src/components/Shell.jsx` (`TopBar({page,onNavigate,onLock})`, `HelpModal`, `ShortcutList`), `src/App.jsx`
- Remove: `src/components/Pixel.jsx`, `src/assets/sprites*`, `src/assets/quotes*`, `src/pages/Archive.jsx` (UI만; 백엔드 archive 채널은 유지)

**Interfaces:**
- `useAutosave({ value, save, delay=600, enabled })` → `{ status: 'idle'|'saving'|'saved'|'error', flush(): Promise }`; 마운트 동안 전역 `flushAllAutosaves()` 레지스트리에 등록. `useUnsavedGuard` 유지.
- `App`: `locked` 상태(`api.app.status` 부팅), `lockNow()` = `await flushAllAutosaves(); await api.app.lock()`; 비밀번호 없으면 `VaultSetupModal` 후 lock; `app:locked` 이벤트 → locked=true; 잠기면 `<LockScreen onUnlocked>`만 렌더. Ctrl+L, 30초 간격 pointerdown → `api.app.touch()`.
- `navigate`가 이동 전 `flushAllAutosaves()`.
- [ ] 화면 확인은 Task 7 E2E로; 이 Task는 `npx vite build` 성공으로 검증 후 커밋.

### Task 4: 홈 + 메모

**Files:** Replace `src/pages/Home.jsx`, `src/pages/Memo.jsx`
- 홈: 카드 2장(오늘 할 일: 추가 입력, 점 클릭 완료, 마감 지난 줄 / 최근 메모 12개, 새 메모).
- 메모: 목록 카드(검색·칩·새 메모) + 종이 카드(제목·본문·카테고리 자동 저장, ★/🔒/🗑, 비밀 메모 열기·다시 잠그기·잠금 풀기, 삭제 되돌리기). 저장 버튼 없음, Ctrl+S flush.
- [ ] `vite build` → 커밋.

### Task 5: 할 일 + 일기

**Files:** Replace `src/pages/Todo.jsx`, `src/pages/Diary.jsx`
- 할 일: 참고 그림 카드, 줄 안 편집, 필터 알약·날짜 달력 팝오버·카테고리·검색, 삭제 되돌리기.
- 일기: 목록 카드(검색, 작은 달력, 기분·태그 칩, 고르기 모드) + 일기 카드(자동 저장), 내보내기 모달(전체/고른 것 × TXT/PDF, 완료 알림 폴더 열기).
- [ ] `vite build` → 커밋.

### Task 6: 설정 + 휴지통

**Files:** Replace `src/pages/Settings.jsx`; Create `src/pages/Trash.jsx`; Modify `src/AppContext.jsx` (`PAGES = ['home','memo','todo','diary','trash','settings']`, Ctrl+1~4만), `electron/ipc/settings.ipc.js` (테마·책상 색 바뀌면 `setTitleBarOverlay`), `electron/main.js` (창 배경·overlay 색)
- [ ] `vite build` → 커밋.

### Task 7: E2E·README·빌드

**Files:** Rewrite `tests/e2e/smoke.mjs`; Modify `README.md`
- E2E 단계: 첫 화면 홈 카드 2장 / 메모 자동 저장 후 이동해도 남음 / 비밀번호 없을 때 Ctrl+L → 만들기 → 잠금 화면 / 잠금 화면 본문에 메모 글자 없음 + 렌더러에서 `retro.memo.list()` 직접 호출 거절 / 틀린·맞는 비밀번호 / 비밀 메모 잠그기·열기·검색 노출 없음 / 할 일 추가·완료·줄 편집·삭제 되돌리기 / 일기 쓰기·PDF/TXT 내보내기 / 휴지통 되살리기 / 설정 테마·책상 색·비밀번호 변경 / 백업·복원 / 잠긴 채 재시작 → 잠금 화면 / DB에 비밀 메모 평문 없음.
- [ ] `npm test`, `npm run test:e2e`, `npm run dist`, `npm run test:e2e:packaged` 모두 통과 → 커밋 → 푸시.
