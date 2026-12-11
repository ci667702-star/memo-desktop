import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppContext, PAGES } from './AppContext';
import { useFeedback } from './components/Feedback';
import { Sidebar, TitleBar, HelpModal } from './components/Shell';
import { isModalOpen } from './components/Modal';
import { api, hasBridge, onBridgeEvent } from './services/api';
import Home from './pages/Home';
import Memo from './pages/Memo';
import Todo from './pages/Todo';
import Diary from './pages/Diary';
import Archive from './pages/Archive';
import Settings from './pages/Settings';

const COMPONENTS = { home: Home, memo: Memo, todo: Todo, diary: Diary, archive: Archive, settings: Settings };

function applySettings(s) {
  const root = document.documentElement;
  root.dataset.theme = s.theme;
  root.dataset.accent = s.accent;
  root.dataset.size = s.fontSize;
}

export default function App() {
  const { notify, notifyError } = useFeedback();
  const [page, setPage] = useState('home');
  const [params, setParams] = useState({});
  const [settings, setSettings] = useState(null);
  const [vault, setVault] = useState(null);
  const [help, setHelp] = useState(false);
  const [bootError, setBootError] = useState('');
  const handlers = useRef({});

  const registerShortcut = useCallback((action, fn) => {
    handlers.current[action] = fn;
    return () => {
      if (handlers.current[action] === fn) delete handlers.current[action];
    };
  }, []);

  const refreshVault = useCallback(() => api.vault.status().then(setVault).catch(notifyError), [notifyError]);

  useEffect(() => {
    if (!hasBridge()) return;
    Promise.all([api.settings.getAll(), api.vault.status()])
      .then(([s, v]) => {
        applySettings(s);
        setSettings(s);
        setVault(v);
      })
      .catch((err) => setBootError(err.message));
    const restored = sessionStorage.getItem('retro:restored');
    if (restored) {
      sessionStorage.removeItem('retro:restored');
      notify(restored);
    }
  }, [notify]);

  useEffect(
    () =>
      onBridgeEvent('vault:locked', () => {
        refreshVault();
        window.dispatchEvent(new CustomEvent('retro:vault-locked'));
        notify({ type: 'info', message: '한동안 사용하지 않아 열린 비밀 메모를 다시 잠갔습니다.' });
      }),
    [refreshVault, notify]
  );

  const navigate = useCallback(async (next, nextParams = {}) => {
    const guard = handlers.current.leave;
    if (guard && !(await guard())) return;
    setPage(next);
    setParams({ ...nextParams, _k: Date.now() });
  }, []);

  const lockAll = useCallback(async () => {
    try {
      await api.vault.lockAll();
      await refreshVault();
      window.dispatchEvent(new CustomEvent('retro:vault-locked'));
      notify({ type: 'info', message: '열린 비밀 메모를 모두 잠갔습니다.' });
    } catch (err) {
      notifyError(err);
    }
  }, [refreshVault, notify, notifyError]);

  const updateSetting = useCallback(
    async (key, value) => {
      const next = await api.settings.set(key, value);
      applySettings(next);
      setSettings(next);
      return next;
    },
    []
  );

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'F1') {
        e.preventDefault();
        setHelp(true);
        return;
      }
      if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
      const key = e.key.toLowerCase();
      if (/^[1-6]$/.test(key)) {
        e.preventDefault();
        if (!isModalOpen()) navigate(PAGES[Number(key) - 1]);
      } else if (key === 'l') {
        e.preventDefault();
        lockAll();
      } else if (['n', 's', 'f'].includes(key)) {
        const action = { n: 'new', s: 'save', f: 'find' }[key];
        e.preventDefault();
        if (handlers.current[action]) handlers.current[action]();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [navigate, lockAll]);

  const ctx = useMemo(
    () => ({ page, params, navigate, settings, updateSetting, vault, refreshVault, lockAll, registerShortcut }),
    [page, params, navigate, settings, updateSetting, vault, refreshVault, lockAll, registerShortcut]
  );

  if (!hasBridge()) {
    return (
      <div className="boot">
        <p>이 화면은 RETRO PERSONAL DESKTOP 앱 안에서만 동작합니다.</p>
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
  if (!settings) return <div className="boot boot-loading">LOADING…</div>;

  const Page = COMPONENTS[page];
  return (
    <AppContext.Provider value={ctx}>
      <div className="app">
        <TitleBar page={page} />
        <div className="app-body">
          <Sidebar page={page} onNavigate={navigate} vault={vault} onLockAll={lockAll} nickname={settings.nickname} />
          <main className={`stage stage-${page}`} key={`${page}-${params._k || 0}`}>
            <Page params={params} />
          </main>
        </div>
      </div>
      {help && <HelpModal onClose={() => setHelp(false)} />}
    </AppContext.Provider>
  );
}
