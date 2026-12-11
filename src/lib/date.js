export const WEEK = ['일', '월', '화', '수', '목', '금', '토'];
export const pad = (n) => String(n).padStart(2, '0');

export const toYmd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const todayYmd = () => toYmd(new Date());
export const thisMonth = () => todayYmd().slice(0, 7);

export function parseYmd(ymd) {
  const [y, m, d] = ymd.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export const fmtDate = (ymd) => {
  const d = parseYmd(ymd);
  return `${d.getFullYear()}.${pad(d.getMonth() + 1)}.${pad(d.getDate())} (${WEEK[d.getDay()]})`;
};

export const fmtLong = (d = new Date()) =>
  `${d.getFullYear()}년 ${d.getMonth() + 1}월 ${d.getDate()}일 ${WEEK[d.getDay()]}요일`;

export const fmtStamp = (iso) => {
  if (!iso) return '';
  const d = new Date(iso);
  return `${d.getFullYear()}.${pad(d.getMonth() + 1)}.${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

export function shiftMonth(month, delta) {
  const [y, m] = month.split('-').map(Number);
  const d = new Date(y, m - 1 + delta, 1);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
}

export const monthLabel = (month) => {
  const [y, m] = month.split('-');
  return `${y}년 ${Number(m)}월`;
};

/** Relative wording for due dates: 오늘 / 내일 / 3일 지남 … */
export function dueLabel(ymd, today = todayYmd()) {
  if (!ymd) return '';
  const diff = Math.round((parseYmd(ymd) - parseYmd(today)) / 86400000);
  if (diff === 0) return '오늘';
  if (diff === 1) return '내일';
  if (diff === -1) return '어제';
  if (diff < 0) return `${-diff}일 지남`;
  return `${diff}일 남음`;
}
