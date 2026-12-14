import { createContext, useCallback, useContext, useMemo, useRef, useState } from 'react';
import { Modal } from './Modal';
import { Icon } from './Icon';

const FeedbackContext = createContext(null);

export function FeedbackProvider({ children }) {
  const [toasts, setToasts] = useState([]);
  const [dialog, setDialog] = useState(null);
  const seq = useRef(0);

  const dismiss = useCallback((id) => setToasts((list) => list.filter((t) => t.id !== id)), []);

  const notify = useCallback(
    (input) => {
      const t = typeof input === 'string' ? { message: input } : input;
      const id = ++seq.current;
      const toast = { type: 'success', ...t, id };
      setToasts((list) => [...list.slice(-2), toast]); // at most three on screen
      const ms = toast.type === 'error' ? 6500 : toast.action ? 7000 : 3600;
      setTimeout(() => dismiss(id), ms);
      return id;
    },
    [dismiss]
  );

  const notifyError = useCallback(
    (err) => {
      // A request cut off by the window lock is expected; the lock screen already says why.
      if (err && err.code === 'APP_LOCKED') return undefined;
      return notify({ type: 'error', message: err?.message || String(err) });
    },
    [notify]
  );

  const confirm = useCallback(
    (opts) =>
      new Promise((resolve) => {
        setDialog({
          title: '확인',
          confirmLabel: '확인',
          cancelLabel: '취소',
          ...opts,
          resolve: (value) => {
            setDialog(null);
            resolve(value);
          },
        });
      }),
    []
  );

  // Called when the window locks: nothing from the unlocked session stays on screen.
  const reset = useCallback(() => {
    setToasts([]);
    setDialog((d) => {
      if (d) setTimeout(() => d.resolve(false), 0);
      return null;
    });
  }, []);

  const value = useMemo(() => ({ notify, notifyError, confirm, reset }), [notify, notifyError, confirm, reset]);

  return (
    <FeedbackContext.Provider value={value}>
      {children}
      <div className="toast-stack" role="status" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className={`toast toast-${t.type}`}>
            <span className="toast-msg">{t.message}</span>
            {t.action && (
              <button
                type="button"
                className="pill pill-sm"
                onClick={() => {
                  t.action.onClick();
                  dismiss(t.id);
                }}
              >
                {t.action.label}
              </button>
            )}
            <button type="button" className="icon-btn" onClick={() => dismiss(t.id)} aria-label="알림 닫기">
              <Icon name="close" size={16} />
            </button>
          </div>
        ))}
      </div>
      {dialog && (
        <Modal
          title={dialog.title}
          size="sm"
          onClose={() => dialog.resolve(false)}
          footer={
            <>
              <button type="button" className="pill" onClick={() => dialog.resolve(false)}>
                {dialog.cancelLabel}
              </button>
              <button
                type="button"
                className={`pill ${dialog.danger ? 'pill-danger' : 'pill-primary'}`}
                onClick={() => dialog.resolve(true)}
                data-autofocus
              >
                {dialog.confirmLabel}
              </button>
            </>
          }
        >
          <div className="confirm-body">{dialog.message}</div>
        </Modal>
      )}
    </FeedbackContext.Provider>
  );
}

export function useFeedback() {
  return useContext(FeedbackContext);
}
