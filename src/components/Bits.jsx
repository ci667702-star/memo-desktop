import { useState } from 'react';
import { PixelArt } from './Pixel';
import { CHARACTERS } from '../assets/sprites';

export function EmptyState({ character = 'boo', title, children, action }) {
  const c = CHARACTERS.find((x) => x.id === character) || CHARACTERS[0];
  return (
    <div className="empty">
      <PixelArt grid={c.grid} size={72} className="empty-art" />
      <p className="empty-title">{title}</p>
      {children && <p className="empty-text">{children}</p>}
      {action}
    </div>
  );
}

export function PageHead({ word, title, children }) {
  return (
    <header className="page-head">
      <div className="page-word" aria-hidden="true">
        {word}
      </div>
      <div className="page-head-row">
        <h1 className="page-title">{title}</h1>
        <div className="page-head-tools">{children}</div>
      </div>
    </header>
  );
}

export function Field({ label, error, hint, children, className = '' }) {
  return (
    <label className={`field ${error ? 'has-error' : ''} ${className}`}>
      <span className="field-label">{label}</span>
      {children}
      {error ? <span className="field-error">{error}</span> : hint ? <span className="field-hint">{hint}</span> : null}
    </label>
  );
}

export function Segmented({ value, onChange, options, label }) {
  return (
    <div className="segmented" role="radiogroup" aria-label={label}>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          className={value === o.value ? 'is-on' : ''}
          onClick={() => onChange(o.value)}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

const MAX_TAGS = 10;

export function TagInput({ value, onChange, id }) {
  const [draft, setDraft] = useState('');
  const [error, setError] = useState('');

  const add = (raw) => {
    const tag = raw.trim().replace(/^#+/, '').replace(/["\\,]/g, '').trim();
    if (!tag) return;
    if (tag.length > 20) return setError('태그는 20자 이하로 입력해 주세요.');
    if (value.some((t) => t.toLowerCase() === tag.toLowerCase())) return setDraft('');
    if (value.length >= MAX_TAGS) return setError('태그는 최대 10개까지 붙일 수 있습니다.');
    setError('');
    onChange([...value, tag]);
    setDraft('');
  };

  return (
    <div className="tag-input-wrap">
      <div className="tag-input">
        {value.map((t) => (
          <span key={t} className="tag-chip">
            #{t}
            <button type="button" onClick={() => onChange(value.filter((x) => x !== t))} aria-label={`${t} 태그 빼기`}>
              ×
            </button>
          </span>
        ))}
        <input
          id={id}
          value={draft}
          placeholder={value.length ? '' : '태그 입력 후 Enter'}
          onChange={(e) => {
            const v = e.target.value;
            if (v.includes(',')) v.split(',').forEach(add);
            else setDraft(v);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
              e.preventDefault();
              add(draft);
            } else if (e.key === 'Backspace' && !draft && value.length) {
              onChange(value.slice(0, -1));
            }
          }}
          onBlur={() => add(draft)}
        />
      </div>
      {error && <span className="field-error">{error}</span>}
    </div>
  );
}
