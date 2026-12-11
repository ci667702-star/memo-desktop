import { useEffect, useId, useRef } from 'react';
import { Icon } from './Icon';

// Only the top-most open modal reacts to Escape and keeps Tab inside itself.
const stack = [];
const FOCUSABLE = 'button:not(:disabled), input:not(:disabled), textarea:not(:disabled), select:not(:disabled), [tabindex]:not([tabindex="-1"])';

export function Modal({ title, onClose, children, footer, size = 'sm', busy = false, className = '' }) {
  const id = useId();
  const ref = useRef(null);
  const busyRef = useRef(busy);
  busyRef.current = busy;
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useEffect(() => {
    stack.push(id);
    const previouslyFocused = document.activeElement;
    const box = ref.current;
    const first = box?.querySelector('[data-autofocus]') || box?.querySelector('input, textarea, select') || box?.querySelector(`${FOCUSABLE}:not(.modal-x)`);
    (first || box)?.focus();

    const onKey = (e) => {
      if (stack[stack.length - 1] !== id) return;
      if (e.key === 'Escape' && !busyRef.current) {
        e.stopPropagation();
        closeRef.current?.();
      } else if (e.key === 'Tab' && box) {
        const items = [...box.querySelectorAll(FOCUSABLE)];
        if (!items.length) return;
        const firstEl = items[0];
        const lastEl = items[items.length - 1];
        if (e.shiftKey && document.activeElement === firstEl) {
          e.preventDefault();
          lastEl.focus();
        } else if (!e.shiftKey && document.activeElement === lastEl) {
          e.preventDefault();
          firstEl.focus();
        } else if (!box.contains(document.activeElement)) {
          e.preventDefault();
          firstEl.focus();
        }
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => {
      window.removeEventListener('keydown', onKey, true);
      stack.splice(stack.indexOf(id), 1);
      if (previouslyFocused && previouslyFocused.focus && document.contains(previouslyFocused)) previouslyFocused.focus();
    };
  }, [id]);

  return (
    <div
      className="modal-backdrop"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !busy) onClose?.();
      }}
    >
      <div ref={ref} className={`card modal modal-${size} ${className}`} role="dialog" aria-modal="true" aria-labelledby={`${id}-title`} tabIndex={-1}>
        <header className="card-head">
          <span className="dots" aria-hidden="true">
            <i />
            <i />
            <i />
          </span>
          <h2 id={`${id}-title`} className="card-title">
            {title}
          </h2>
          {onClose ? (
            <button type="button" className="icon-btn modal-x" onClick={onClose} disabled={busy} aria-label="닫기">
              <Icon name="close" size={18} />
            </button>
          ) : (
            <span />
          )}
        </header>
        <div className="card-body">{children}</div>
        {footer && <footer className="modal-foot">{footer}</footer>}
      </div>
    </div>
  );
}

export const isModalOpen = () => stack.length > 0;
