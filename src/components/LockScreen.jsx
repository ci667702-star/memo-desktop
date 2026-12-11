import { useEffect, useRef, useState } from 'react';
import { api } from '../services/api';

function BigLock() {
  return (
    <svg className="lock-icon" width="96" height="104" viewBox="0 0 48 52" aria-hidden="true">
      <path d="M14 22v-7a10 10 0 0120 0v7" fill="none" stroke="currentColor" strokeWidth="5" strokeLinecap="round" />
      <rect x="6" y="21" width="36" height="28" rx="6" fill="var(--card)" stroke="var(--edge)" strokeWidth="3.5" />
      <rect x="21.5" y="29" width="5" height="11" rx="2.5" fill="var(--edge)" />
    </svg>
  );
}

/** Full-window lock (the user's sketch): a lock and one password line. Nothing else is rendered. */
export function LockScreen({ onUnlocked }) {
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [wait, setWait] = useState(0);
  const inputRef = useRef(null);

  useEffect(() => {
    api.app
      .status()
      .then((s) => setWait(Math.ceil(s.retryAfterMs / 1000)))
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (wait <= 0) return undefined;
    const t = setTimeout(() => setWait((w) => w - 1), 1000);
    return () => clearTimeout(t);
  }, [wait]);

  useEffect(() => {
    if (!busy && wait <= 0) inputRef.current?.focus();
  }, [busy, wait]);

  const submit = async (e) => {
    e.preventDefault();
    if (!password || busy || wait > 0) return;
    setBusy(true);
    setError('');
    try {
      await api.app.unlock(password);
      onUnlocked();
    } catch (err) {
      setPassword('');
      setError(err.code === 'TOO_MANY_TRIES' ? '' : err.message);
      if (err.code === 'TOO_MANY_TRIES' || err.code === 'BAD_PASSWORD') {
        const s = await api.app.status().catch(() => null);
        if (s && s.retryAfterMs > 0) setWait(Math.ceil(s.retryAfterMs / 1000));
      }
      setBusy(false);
    }
  };

  return (
    <div className="lock-screen" role="main" aria-label="잠금 화면">
      <BigLock />
      <form onSubmit={submit}>
        <label className="sr-only" htmlFor="lock-password">
          비밀번호
        </label>
        <input
          id="lock-password"
          ref={inputRef}
          className="input lock-input"
          type="password"
          autoComplete="current-password"
          placeholder={wait > 0 ? `${wait}초 뒤에 다시 입력할 수 있어요` : '비밀번호'}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          disabled={busy || wait > 0}
        />
        <p className="lock-error" role="alert">
          {wait > 0 ? '비밀번호를 5번 틀려서 잠시 입력을 막았습니다.' : error}
        </p>
        <p className="lock-hint">{busy ? '확인 중…' : '비밀번호 입력 후 Enter'}</p>
      </form>
    </div>
  );
}
