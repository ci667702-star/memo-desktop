/**
 * The window-like card from the reference: three dots, a centered title, an optional control
 * on the right, a thick rule under the head, then a scrolling body.
 */
export function Card({ title, left, right, children, footer, className = '', bodyClassName = '', as: Tag = 'section', ...rest }) {
  return (
    <Tag className={`card ${className}`} aria-label={typeof title === 'string' ? title : undefined} {...rest}>
      <header className="card-head">
        <div className="card-head-left">
          <span className="dots" aria-hidden="true">
            <i />
            <i />
            <i />
          </span>
          {left}
        </div>
        <h2 className="card-title">{title}</h2>
        <div className="card-head-right">{right}</div>
      </header>
      <div className={`card-body ${bodyClassName}`}>{children}</div>
      {footer && <footer className="card-foot">{footer}</footer>}
    </Tag>
  );
}

export function SearchInput({ value, onChange, placeholder = '찾기…', inputRef, label = '찾기', ...rest }) {
  return (
    <label className="search">
      <span className="sr-only">{label}</span>
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" aria-hidden="true">
        <circle cx="10.5" cy="10.5" r="6" />
        <path d="M15 15l5 5" strokeLinecap="round" />
      </svg>
      <input
        ref={inputRef}
        className="input input-search"
        type="search"
        value={value}
        placeholder={placeholder}
        onChange={(e) => onChange(e.target.value)}
        {...rest}
      />
    </label>
  );
}
