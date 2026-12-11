import { useState } from 'react';
import { Modal } from './Modal';
import { Field } from './Bits';
import { Icon } from './Pixel';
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
    <Modal title={title} size="sm" onClose={onClose} busy={busy} tone="field">
      <form onSubmit={submit} className="password-form">
        <div className="password-art" aria-hidden="true">
          <Icon name="lock" size={36} />
        </div>
        {description && <p className="password-desc">{description}</p>}
        <Field label="비밀번호" error={error}>
          <input
            type="password"
            value={password}
            autoComplete="current-password"
            onChange={(e) => setPassword(e.target.value)}
            data-autofocus
            disabled={busy}
          />
        </Field>
        <div className="form-actions">
          <button type="button" className="btn btn-on-field" onClick={onClose} disabled={busy}>
            취소
          </button>
          <button type="submit" className="btn btn-invert" disabled={busy}>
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

/** First-time password setup for locked memos. */
export function VaultSetupModal({ onDone, onClose }) {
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
    <Modal title="메모 잠금 비밀번호 만들기" size="sm" onClose={onClose} busy={busy} tone="field">
      <form onSubmit={submit} className="password-form">
        <p className="password-desc">잠긴 메모를 열 때 쓰는 비밀번호입니다. 모든 잠긴 메모가 이 비밀번호 하나로 보호됩니다.</p>
        <Field label="새 비밀번호" hint="4~64자">
          <input type="password" value={next} onChange={(e) => setNext(e.target.value)} autoComplete="new-password" data-autofocus />
        </Field>
        <Field label="한 번 더 입력" error={error}>
          <input type="password" value={again} onChange={(e) => setAgain(e.target.value)} autoComplete="new-password" />
        </Field>
        <p className="warning-note">{RECOVERY_WARNING}</p>
        <div className="form-actions">
          <button type="button" className="btn btn-on-field" onClick={onClose} disabled={busy}>
            취소
          </button>
          <button type="submit" className="btn btn-invert" disabled={busy}>
            {busy ? '만드는 중…' : '비밀번호 만들기'}
          </button>
        </div>
      </form>
    </Modal>
  );
}

export { validateNew };
