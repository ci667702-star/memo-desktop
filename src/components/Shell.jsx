import { useState } from 'react';
import { PixelArt, Icon } from './Pixel';
import { Modal } from './Modal';
import { CHARACTERS } from '../assets/sprites';

export const NAV = [
  { id: 'home', word: 'Home', ko: '오늘의 화면' },
  { id: 'memo', word: 'Memo', ko: '메모' },
  { id: 'todo', word: 'Todo', ko: '할 일' },
  { id: 'diary', word: 'Diary', ko: '일기장' },
  { id: 'archive', word: 'Archive', ko: '기록 보관소' },
  { id: 'settings', word: 'Settings', ko: '설정' },
];

export function TitleBar({ page }) {
  const item = NAV.find((n) => n.id === page);
  return (
    <div className="titlebar">
      <span className="titlebar-logo" aria-hidden="true">
        <PixelArt grid={CHARACTERS[4].grid} size={18} />
      </span>
      <span className="titlebar-name">Retro Personal Desktop</span>
      <span className="titlebar-path" aria-hidden="true">
        A:\HIDEOUT\{item ? item.word.toUpperCase() : ''}
        <span className="cursor">_</span>
      </span>
    </div>
  );
}

export function Sidebar({ page, onNavigate, vault, onLockAll, nickname }) {
  const [poke, setPoke] = useState(0);
  const mascot = CHARACTERS[0];
  const openCount = vault?.unlockedMemoIds?.length || 0;

  return (
    <nav className="sidebar" aria-label="메뉴">
      <ul className="ladder">
        {NAV.map((n, i) => (
          <li key={n.id}>
            <button
              type="button"
              className={`ladder-item ${page === n.id ? 'is-active' : ''}`}
              aria-current={page === n.id ? 'page' : undefined}
              onClick={() => onNavigate(n.id)}
              title={`${n.ko} (Ctrl+${i + 1})`}
            >
              <span className="ladder-word">{n.word}</span>
              <span className="ladder-ko">{n.ko}</span>
            </button>
          </li>
        ))}
      </ul>

      <div className="sidebar-foot">
        <button
          type="button"
          className={`sky-window ${poke ? 'is-poked' : ''}`}
          onClick={() => setPoke((p) => p + 1)}
          onAnimationEnd={() => setPoke(0)}
          aria-label={`${mascot.name}: ${mascot.line}`}
        >
          <span className="sky" aria-hidden="true" />
          <PixelArt grid={mascot.grid} size={64} className="sky-mascot" />
        </button>
        <p className="sidebar-owner">{nickname ? `${nickname}의 아지트` : '나만의 비밀 아지트'}</p>
        <div className={`vault-line ${openCount ? 'is-open' : ''}`}>
          <Icon name={openCount ? 'unlock' : 'lock'} size={12} />
          {openCount ? (
            <>
              <span>비밀 메모 {openCount}개 열림</span>
              <button type="button" className="vault-lock-btn" onClick={onLockAll} title="Ctrl+L">
                모두 잠그기
              </button>
            </>
          ) : (
            <span>비밀 메모 잠김</span>
          )}
        </div>
      </div>
    </nav>
  );
}

const SHORTCUTS = [
  ['Ctrl + 1 ~ 6', '메뉴 이동 (홈 · 메모 · 할 일 · 일기 · 보관소 · 설정)'],
  ['Ctrl + N', '지금 화면에서 새로 만들기'],
  ['Ctrl + S', '편집 중인 내용 저장'],
  ['Ctrl + F', '검색창으로 이동'],
  ['Ctrl + L', '열린 비밀 메모 모두 잠그기'],
  ['Esc', '창 닫기 / 편집 취소'],
  ['F1', '단축키 보기'],
];

export function ShortcutList() {
  return (
    <dl className="shortcut-list">
      {SHORTCUTS.map(([k, d]) => (
        <div key={k}>
          <dt>
            <kbd>{k}</kbd>
          </dt>
          <dd>{d}</dd>
        </div>
      ))}
    </dl>
  );
}

export function HelpModal({ onClose }) {
  return (
    <Modal title="키보드 단축키" onClose={onClose} size="sm">
      <ShortcutList />
    </Modal>
  );
}
