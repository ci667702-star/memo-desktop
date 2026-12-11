import { createContext, useCallback, useContext, useMemo, useRef, useState } from 'react';
import { Modal } from './Modal';
import { Icon } from './Pixel';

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

  const notifyError = useCallback((err) => notify({ type: 'error', message: err?.message || String(err) }), [notify]);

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

  const value = useMemo(() => ({ notify, notifyError, confirm }), [notify, notifyError, confirm]);

  return (
    <FeedbackContext.Provider value={value}>
      {children}
      <div className="toast-stack" role="status" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className={`toast toast-${t.type}`}>
            <span className="toast-mark" aria-hidden="true">
              <Icon name={t.type === 'error' ? 'close' : 'check'} size={12} />
            </span>
            <span className="toast-msg">{t.message}</span>
            {t.action && (
              <button
                type="button"
                className="toast-action"
                onClick={() => {
                  t.action.onClick();
                  dismiss(t.id);
                }}
              >
                {t.action.label}
              </button>
            )}
            <button type="button" className="toast-x" onClick={() => dismiss(t.id)} aria-label="알림 닫기">
              <Icon name="close" size={10} />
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
              <button type="button" className="btn" onClick={() => dialog.resolve(false)}>
                {dialog.cancelLabel}
              </button>
              <button
                type="button"
                className={`btn ${dialog.danger ? 'btn-danger' : 'btn-primary'}`}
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
