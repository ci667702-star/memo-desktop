import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppContext, PAGES } from './AppContext';
import { useFeedback } from './components/Feedback';
import { TopBar, HelpModal } from './components/Shell';
import { LockScreen } from './components/LockScreen';
import { VaultSetupModal } from './components/PasswordModals';
import { isModalOpen } from './components/Modal';
import { flushAllAutosaves } from './hooks/useAutosave';
import { api, hasBridge, onBridgeEvent } from './services/api';
import Memo from './pages/Memo';
import Todo from './pages/Todo';
import Diary from './pages/Diary';
import Trash from './pages/Trash';
import Settings from './pages/Settings';

const COMPONENTS = { memo: Memo, todo: Todo, diary: Diary, trash: Trash, settings: Settings };
const TOUCH_EVERY_MS = 30000;

function applySettings(s) {
  const root = document.documentElement;
  root.dataset.theme = s.theme;
  root.dataset.size = s.fontSize;
}

export default function App() {
  const { notify, notifyError, reset } = useFeedback();
  const [page, setPage] = useState('memo');
  const [params, setParams] = useState({});
  const [settings, setSettings] = useState(null);
  const [vault, setVault] = useState(null);
  const [locked, setLocked] = useState(null);
  const [setupForLock, setSetupForLock] = useState(false);
  const [help, setHelp] = useState(false);
  const [bootError, setBootError] = useState('');
  const handlers = useRef({});
  const lockedRef = useRef(locked);
  lockedRef.current = locked;

  const registerShortcut = useCallback((action, fn) => {
    handlers.current[action] = fn;
    return () => {
      if (handlers.current[action] === fn) delete handlers.current[action];
    };
  }, []);

  const refreshVault = useCallback(() => api.vault.status().then(setVault).catch(notifyError), [notifyError]);

  useEffect(() => {
    if (!hasBridge()) return;
    Promise.all([api.settings.getAll(), api.app.status()])
      .then(([s, a]) => {
        applySettings(s);
        setSettings(s);
        setLocked(a.locked);
        if (!a.locked) refreshVault();
      })
      .catch((err) => setBootError(err.message));
    const restored = sessionStorage.getItem('retro:restored');
    if (restored) {
      sessionStorage.removeItem('retro:restored');
      notify(restored);
    }
  }, [notify, refreshVault]);

  const showLocked = useCallback(() => {
    reset();
    setHelp(false);
    setSetupForLock(false);
    setLocked(true);
  }, [reset]);

  useEffect(() => onBridgeEvent('app:locked', showLocked), [showLocked]);

  const lockNow = useCallback(async () => {
    if (lockedRef.current) return;
    await flushAllAutosaves();
    try {
      await api.app.lock();
      showLocked();
    } catch (err) {
      if (err.code === 'VAULT_NOT_SET') setSetupForLock(true);
      else if (err.code === 'APP_LOCKED') showLocked(); // the main process got there first
      else notifyError(err);
    }
  }, [showLocked, notifyError]);

  // The window was left (another window clicked, minimized, screen locked): save, then lock.
  useEffect(() => onBridgeEvent('app:lock-request', () => lockNow()), [lockNow]);

  const onUnlocked = useCallback(() => {
    setLocked(false);
    setParams((p) => ({ ...p, _k: Date.now() }));
    refreshVault();
  }, [refreshVault]);

  // Mouse activity keeps the idle auto-lock away (typing is seen by the main process itself).
  useEffect(() => {
    let last = 0;
    const onActivity = () => {
      const now = Date.now();
      if (now - last < TOUCH_EVERY_MS || lockedRef.current) return;
      last = now;
      api.app.touch().catch(() => {});
    };
    window.addEventListener('pointerdown', onActivity, true);
    window.addEventListener('wheel', onActivity, { capture: true, passive: true });
    return () => {
      window.removeEventListener('pointerdown', onActivity, true);
      window.removeEventListener('wheel', onActivity, true);
    };
  }, []);

  const navigate = useCallback(async (next, nextParams = {}) => {
    const guard = handlers.current.leave;
    if (guard && !(await guard())) return;
    await flushAllAutosaves();
    setPage(next);
    setParams({ ...nextParams, _k: Date.now() });
  }, []);

  const updateSetting = useCallback(async (key, value) => {
    const next = await api.settings.set(key, value);
    applySettings(next);
    setSettings(next);
    return next;
  }, []);

  useEffect(() => {
    const onKey = (e) => {
      if (lockedRef.current) return;
      if (e.key === 'F1') {
        e.preventDefault();
        setHelp(true);
        return;
      }
      if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
      const key = e.key.toLowerCase();
      if (key === 'l') {
        e.preventDefault();
        lockNow();
      } else if (/^[1-3]$/.test(key)) {
        e.preventDefault();
        if (!isModalOpen()) navigate(PAGES[Number(key) - 1]);
      } else if (['n', 's', 'f'].includes(key)) {
        e.preventDefault();
        if (isModalOpen() && key !== 's') return;
        const action = { n: 'new', s: 'save', f: 'find' }[key];
        if (key === 's') flushAllAutosaves();
        if (handlers.current[action]) handlers.current[action]();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [navigate, lockNow]);

  const ctx = useMemo(
    () => ({ page, params, navigate, settings, updateSetting, vault, refreshVault, lockNow, registerShortcut }),
    [page, params, navigate, settings, updateSetting, vault, refreshVault, lockNow, registerShortcut]
  );

  if (!hasBridge()) {
    return (
      <div className="boot">
        <p>이 화면은 데스크톱 앱 안에서만 동작합니다.</p>
        <p>
          <code>npm run dev</code> 로 실행해 주세요.
        </p>
      </div>
    );
  }
  if (bootError) {
    return (
      <div className="boot">
        <p>데이터를 불러오지 못했습니다.</p>
        <p>{bootError}</p>
      </div>
    );
  }
  if (!settings || locked === null) return <div className="boot">불러오는 중…</div>;
  if (locked) return <LockScreen onUnlocked={onUnlocked} />;

  const Page = COMPONENTS[page];
  return (
    <AppContext.Provider value={ctx}>
      <div className="app">
        <TopBar page={page} onNavigate={navigate} onLock={lockNow} />
        <main className={`stage stage-${page}`} key={`${page}-${params._k || 0}`}>
          <Page params={params} />
        </main>
      </div>
      {help && <HelpModal onClose={() => setHelp(false)} />}
      {setupForLock && (
        <VaultSetupModal
          reason="창을 잠그려면 먼저 비밀번호가 필요합니다."
          onClose={() => setSetupForLock(false)}
          onDone={async () => {
            setSetupForLock(false);
            await refreshVault();
            lockNow();
          }}
        />
      )}
    </AppContext.Provider>
  );
}
