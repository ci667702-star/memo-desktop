import { useState } from 'react';
import { Modal } from './Modal';
import { Field } from './Bits';
import { api } from '../services/api';

/** Asks for the memo-lock password and calls onSubmit(password); keeps the dialog open on errors. */
export function PasswordModal({ title, description, confirmLabel = '열기', onSubmit, onClose }) {
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    if (!password) return setError('비밀번호를 입력해 주세요.');
    setBusy(true);
    setError('');
    try {
      await onSubmit(password);
    } catch (err) {
      setError(err.message);
      setPassword('');
      setBusy(false);
    }
  };

  return (
    <Modal title={title} size="sm" onClose={onClose} busy={busy}>
      <form onSubmit={submit} className="form">
        {description && <p style={{ margin: 0 }}>{description}</p>}
        <Field label="비밀번호" error={error}>
          <input
            className="input"
            type="password"
            value={password}
            autoComplete="current-password"
            onChange={(e) => setPassword(e.target.value)}
            data-autofocus
            disabled={busy}
          />
        </Field>
        <div className="form-actions">
          <button type="button" className="pill" onClick={onClose} disabled={busy}>
            취소
          </button>
          <button type="submit" className="pill pill-primary" disabled={busy}>
            {busy ? '확인 중…' : confirmLabel}
          </button>
        </div>
      </form>
    </Modal>
  );
}

export const RECOVERY_WARNING =
  '비밀번호를 잊어버리면 잠긴 메모를 복구할 방법이 없습니다. 비밀번호는 어디에도 평문으로 저장되지 않기 때문에 개발자도 되찾아 줄 수 없습니다.';

function validateNew(next, again) {
  if (next.length < 4 || next.length > 64) return '비밀번호는 4자 이상 64자 이하로 입력해 주세요.';
  if (next !== again) return '두 비밀번호가 서로 다릅니다.';
  return '';
}

/** First-time password setup: one password for the window lock and secret memos. */
export function VaultSetupModal({ onDone, onClose, reason }) {
  const [next, setNext] = useState('');
  const [again, setAgain] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    const problem = validateNew(next, again);
    if (problem) return setError(problem);
    setBusy(true);
    try {
      await api.vault.setup(next);
      onDone();
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };

  return (
    <Modal title="비밀번호 만들기" size="sm" onClose={onClose} busy={busy}>
      <form onSubmit={submit} className="form">
        <p style={{ margin: 0 }}>
          {reason ? `${reason} ` : ''}창을 잠그고 풀 때, 비밀 메모를 열 때 이 비밀번호 하나를 씁니다.
        </p>
        <Field label="새 비밀번호" hint="4~64자">
          <input className="input" type="password" value={next} onChange={(e) => setNext(e.target.value)} autoComplete="new-password" data-autofocus />
        </Field>
        <Field label="한 번 더 입력" error={error}>
          <input className="input" type="password" value={again} onChange={(e) => setAgain(e.target.value)} autoComplete="new-password" />
        </Field>
        <p className="note">{RECOVERY_WARNING}</p>
        <div className="form-actions">
          <button type="button" className="pill" onClick={onClose} disabled={busy}>
            취소
          </button>
          <button type="submit" className="pill pill-primary" disabled={busy}>
            {busy ? '만드는 중…' : '비밀번호 만들기'}
          </button>
        </div>
      </form>
    </Modal>
  );
}

export { validateNew };
