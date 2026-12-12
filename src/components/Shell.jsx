import { useEffect, useRef, useState } from 'react';
import { Modal } from './Modal';
import { Icon } from './Icon';

const NAV = [
  { id: 'home', label: '홈', key: '1' },
  { id: 'memo', label: '메모', key: '2' },
  { id: 'todo', label: '할 일', key: '3' },
  { id: 'diary', label: '일기', key: '4' },
];
const EXTRA = [
  { id: 'trash', label: '휴지통', icon: 'trash' },
  { id: 'settings', label: '설정', icon: 'settings' },
];

/** In a narrow window the page pills fold into one button that opens this list. */
function NavMenu({ page, onNavigate }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const onDown = (e) => {
      if (!ref.current?.contains(e.target)) setOpen(false);
    };
    const onKey = (e) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setOpen(false);
      }
    };
    window.addEventListener('pointerdown', onDown);
    window.addEventListener('keydown', onKey, true);
    return () => {
      window.removeEventListener('pointerdown', onDown);
      window.removeEventListener('keydown', onKey, true);
    };
  }, [open]);
  const current = [...NAV, ...EXTRA].find((n) => n.id === page);
  const go = (id) => {
    setOpen(false);
    onNavigate(id);
  };
  return (
    <div className="nav-menu" ref={ref}>
      <button type="button" className="pill" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        <Icon name="menu" size={14} /> {current ? current.label : '메뉴'}
      </button>
      {open && (
        <ul className="popover nav-pop" role="menu" aria-label="메뉴">
          {[...NAV, ...EXTRA].map((n) => (
            <li key={n.id} role="none">
              <button type="button" role="menuitem" className={`nav-item ${page === n.id ? 'is-on' : ''}`} onClick={() => go(n.id)}>
                <span>{n.label}</span>
                {n.key && <kbd>Ctrl+{n.key}</kbd>}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/**
 * Top bar and drag area. Wide: page pills, trash, settings, lock. Narrower: trash/settings/lock
 * lose their labels. Narrowest: the page pills fold into a menu button.
 */
export function TopBar({ page, onNavigate, onLock }) {
  return (
    <header className="topbar">
      <span className="dots" aria-hidden="true">
        <i />
        <i />
        <i />
      </span>
      <span className="brand">내 메모장</span>
      <nav className="pill-group nav-full" aria-label="메뉴">
        {NAV.map((n) => (
          <button
            key={n.id}
            type="button"
            className={`pill ${page === n.id ? 'is-on' : ''}`}
            aria-current={page === n.id ? 'page' : undefined}
            title={`Ctrl+${n.key}`}
            onClick={() => onNavigate(n.id)}
          >
            {n.label}
          </button>
        ))}
      </nav>
      <NavMenu page={page} onNavigate={onNavigate} />
      <span className="topbar-spacer" />
      {EXTRA.map((n) => (
        <button
          key={n.id}
          type="button"
          className={`pill nav-full ${page === n.id ? 'is-on' : ''}`}
          aria-label={n.label}
          aria-current={page === n.id ? 'page' : undefined}
          title={n.label}
          onClick={() => onNavigate(n.id)}
        >
          <Icon name={n.icon} size={14} /> <span className="pill-label">{n.label}</span>
        </button>
      ))}
      <button type="button" className="pill pill-primary" onClick={onLock} aria-label="잠금" title="창 전체를 잠급니다 (Ctrl+L)">
        <Icon name="lock" size={14} /> <span className="pill-label">잠금</span> <kbd>Ctrl+L</kbd>
      </button>
    </header>
  );
}

export const SHORTCUTS = [
  ['Ctrl + L', '창 전체 잠그기'],
  ['Ctrl + 1 ~ 4', '홈 · 메모 · 할 일 · 일기'],
  ['Ctrl + N', '새 메모 · 할 일 · 일기'],
  ['Ctrl + F', '찾기'],
  ['Ctrl + S', '지금 바로 저장'],
  ['F1', '단축키 보기'],
];

export function ShortcutList() {
  return (
    <ul className="rows shortcut-list">
      {SHORTCUTS.map(([k, label]) => (
        <li key={k} className="row" style={{ gridTemplateColumns: '130px 1fr' }}>
          <kbd className="chip">{k}</kbd>
          <span>{label}</span>
        </li>
      ))}
    </ul>
  );
}

export function HelpModal({ onClose }) {
  return (
    <Modal title="단축키" onClose={onClose}>
      <ShortcutList />
    </Modal>
  );
}
