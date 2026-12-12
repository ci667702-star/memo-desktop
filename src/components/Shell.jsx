import { Modal } from './Modal';
import { Icon } from './Icon';

const NAV = [
  { id: 'home', label: '홈', key: '1' },
  { id: 'memo', label: '메모', key: '2' },
  { id: 'todo', label: '할 일', key: '3' },
  { id: 'diary', label: '일기', key: '4' },
];

/** Desk-level bar: page pills on the left, trash/settings/lock on the right. Doubles as the drag area. */
export function TopBar({ page, onNavigate, onLock }) {
  return (
    <header className="topbar">
      <span className="dots" aria-hidden="true">
        <i />
        <i />
        <i />
      </span>
      <span className="brand">내 메모장</span>
      <nav className="pill-group" aria-label="메뉴">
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
      <span className="topbar-spacer" />
      <button type="button" className={`pill ${page === 'trash' ? 'is-on' : ''}`} onClick={() => onNavigate('trash')}>
        <Icon name="trash" size={16} /> 휴지통
      </button>
      <button type="button" className={`pill ${page === 'settings' ? 'is-on' : ''}`} onClick={() => onNavigate('settings')}>
        <Icon name="settings" size={16} /> 설정
      </button>
      <button type="button" className="pill pill-primary" onClick={onLock} title="창 전체를 잠급니다 (Ctrl+L)">
        <Icon name="lock" size={16} /> 잠금 <kbd>Ctrl+L</kbd>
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
