// Simple black line icons (24px grid, 2.2 stroke). Filled shapes where the reference uses solid icons.
const PATHS = {
  plus: <path d="M12 5v14M5 12h14" />,
  menu: <path d="M4 7h16M4 12h16M4 17h16" />,
  close: <path d="M6 6l12 12M18 6L6 18" />,
  check: <path d="M5 12.5l4.5 4.5L19 7.5" />,
  left: <path d="M15 5l-7 7 7 7" />,
  right: <path d="M9 5l7 7-7 7" />,
  search: (
    <>
      <circle cx="10.5" cy="10.5" r="6" />
      <path d="M15 15l5 5" />
    </>
  ),
  filter: <path d="M4 5h16l-6 7.5V19l-4 1.5v-8z" fill="currentColor" />,
  pencil: (
    <>
      <path d="M4 20l1-4.5L15.5 5a2.1 2.1 0 013 3L8 18.5z" fill="currentColor" />
      <path d="M13.5 7l3.5 3.5" stroke="var(--card)" />
    </>
  ),
  trash: (
    <>
      <path d="M4 6.5h16" />
      <path d="M9.5 6.5V4.5h5v2" />
      <path d="M6.5 6.5l1 13.5h9l1-13.5z" fill="currentColor" />
      <path d="M10.3 10v6.5M13.7 10v6.5" stroke="var(--card)" />
    </>
  ),
  lock: (
    <>
      <path d="M8 10.5V8a4 4 0 018 0v2.5" />
      <rect x="5" y="10.5" width="14" height="10" rx="2" fill="currentColor" />
      <path d="M12 14.5v2.5" stroke="var(--card)" />
    </>
  ),
  unlock: (
    <>
      <path d="M8 10.5V8a4 4 0 017.6-1.7" />
      <rect x="5" y="10.5" width="14" height="10" rx="2" />
      <path d="M12 14.5v2.5" />
    </>
  ),
  star: <path d="M12 3.8l2.5 5.3 5.7.7-4.2 4 1.1 5.7L12 16.7l-5.1 2.8L8 13.8l-4.2-4 5.7-.7z" />,
  starOn: <path d="M12 3.8l2.5 5.3 5.7.7-4.2 4 1.1 5.7L12 16.7l-5.1 2.8L8 13.8l-4.2-4 5.7-.7z" fill="currentColor" />,
  calendar: (
    <>
      <rect x="4" y="5.5" width="16" height="14.5" rx="2" />
      <path d="M4 10h16M8.5 3.5v4M15.5 3.5v4" />
    </>
  ),
  export: (
    <>
      <path d="M12 15V4M7.5 8.5L12 4l4.5 4.5" />
      <path d="M5 14v5.5h14V14" />
    </>
  ),
  folder: <path d="M3.5 6.5h6l2 2h9v11h-17z" />,
  restore: (
    <>
      <path d="M4.5 12a7.5 7.5 0 102.2-5.3" />
      <path d="M4 4.5v4h4" />
    </>
  ),
  settings: (
    <>
      <circle cx="12" cy="12" r="3" />
      <path d="M12 2.8v3M12 18.2v3M2.8 12h3M18.2 12h3M5.5 5.5l2.1 2.1M16.4 16.4l2.1 2.1M5.5 18.5l2.1-2.1M16.4 7.6l2.1-2.1" />
    </>
  ),
  help: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M9.6 9.5a2.5 2.5 0 114 2c-1 .6-1.6 1.1-1.6 2.2" />
      <path d="M12 16.8v.2" />
    </>
  ),
};

export function Icon({ name, size = 16, className = '', title }) {
  const body = PATHS[name] || PATHS.help;
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={`icon ${className}`}
      aria-hidden={title ? undefined : true}
      role={title ? 'img' : undefined}
    >
      {title && <title>{title}</title>}
      {body}
    </svg>
  );
}

export const MOODS = ['HAPPY', 'EXCITED', 'NORMAL', 'TIRED', 'SAD', 'ANGRY'];
export const MOOD_LABELS = { HAPPY: '행복', EXCITED: '신남', NORMAL: '보통', TIRED: '피곤', SAD: '슬픔', ANGRY: '화남' };
export const MOOD_COLORS = {
  HAPPY: '#f7d27a',
  EXCITED: '#f2a47c',
  NORMAL: '#e6dcc8',
  TIRED: '#c9b8e8',
  SAD: '#9cc3ea',
  ANGRY: '#f27c7c',
};

const MOUTHS = {
  HAPPY: <path d="M8.5 13.5c1.8 2.2 5.2 2.2 7 0" />,
  EXCITED: <path d="M8 13h8c-.6 3-7.4 3-8 0z" fill="#111" />,
  NORMAL: <path d="M9 14.5h6" />,
  TIRED: <path d="M9.5 15c1.6-1 3.4-1 5 0" />,
  SAD: <path d="M8.5 16c1.8-2.2 5.2-2.2 7 0" />,
  ANGRY: <path d="M8.8 15.8c2-1.4 4.4-1.4 6.4 0" />,
};
const EYES = {
  TIRED: <path d="M8 10h2.6M13.4 10H16" />,
  ANGRY: <path d="M7.8 8.6l2.8 1.2M16.2 8.6l-2.8 1.2" />,
};

/** A coloured face circle for a diary mood. */
export function MoodIcon({ mood, size = 22, withTitle = true }) {
  const m = MOOD_COLORS[mood] ? mood : 'NORMAL';
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" className="mood" role={withTitle ? 'img' : undefined} aria-hidden={withTitle ? undefined : true}>
      {withTitle && <title>{MOOD_LABELS[m]}</title>}
      <circle cx="12" cy="12" r="10" fill={MOOD_COLORS[m]} stroke="#111" strokeWidth="2" />
      <g stroke="#111" strokeWidth="1.8" strokeLinecap="round" fill="none">
        {EYES[m] || (
          <>
            <circle cx="9.2" cy="10" r="0.9" fill="#111" />
            <circle cx="14.8" cy="10" r="0.9" fill="#111" />
          </>
        )}
        {MOUTHS[m]}
      </g>
    </svg>
  );
}
