import { useEffect, useId, useRef } from 'react';
import { Icon } from './Pixel';

// Only the top-most open modal reacts to Escape.
const stack = [];

export function Modal({ title, onClose, children, footer, size = 'md', busy = false, tone = 'paper', className = '' }) {
  const id = useId();
  const ref = useRef(null);
  const busyRef = useRef(busy);
  busyRef.current = busy;
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useEffect(() => {
    stack.push(id);
    const previouslyFocused = document.activeElement;
    const focusable = ref.current?.querySelector('[data-autofocus], input, textarea, select, button:not(.modal-x)');
    (focusable || ref.current)?.focus();

    const onKey = (e) => {
      if (e.key === 'Escape' && stack[stack.length - 1] === id && !busyRef.current) {
        e.stopPropagation();
        closeRef.current?.();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      stack.splice(stack.indexOf(id), 1);
      if (previouslyFocused && previouslyFocused.focus) previouslyFocused.focus();
    };
  }, [id]);

  return (
    <div
      className="modal-backdrop"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !busy) onClose?.();
      }}
    >
      <div
        ref={ref}
        className={`modal modal-${size} modal-${tone} ${className}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby={`${id}-title`}
        tabIndex={-1}
      >
        <header className="modal-bar">
          <h2 id={`${id}-title`}>{title}</h2>
          {onClose && (
            <button type="button" className="modal-x" onClick={onClose} disabled={busy} aria-label="닫기">
              <Icon name="close" size={12} />
            </button>
          )}
        </header>
        <div className="modal-body">{children}</div>
        {footer && <footer className="modal-foot">{footer}</footer>}
      </div>
    </div>
  );
}

export const isModalOpen = () => stack.length > 0;
