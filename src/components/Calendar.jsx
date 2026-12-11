import { pad, shiftMonth, monthLabel, todayYmd, WEEK } from '../lib/date';
import { Icon } from './Icon';

/**
 * Month grid used by HOME, TODO and DIARY. `renderMarker(ymd)` draws per-day data.
 */
export function Calendar({ month, onMonthChange, selected, onSelect, renderMarker, compact = false, label = '달력' }) {
  const [y, m] = month.split('-').map(Number);
  const startDay = new Date(y, m - 1, 1).getDay();
  const days = new Date(y, m, 0).getDate();
  const today = todayYmd();
  const cells = [];
  for (let i = 0; i < startDay; i++) cells.push(null);
  for (let d = 1; d <= days; d++) cells.push(`${month}-${pad(d)}`);

  return (
    <div className={`calendar ${compact ? 'calendar-compact' : ''}`} aria-label={label}>
      <div className="cal-head">
        <button type="button" className="icon-btn" onClick={() => onMonthChange(shiftMonth(month, -1))} aria-label="이전 달">
          <Icon name="left" />
        </button>
        <span className="cal-title">{monthLabel(month)}</span>
        <button type="button" className="icon-btn" onClick={() => onMonthChange(shiftMonth(month, 1))} aria-label="다음 달">
          <Icon name="right" />
        </button>
        {month !== today.slice(0, 7) && (
          <button type="button" className="chip" onClick={() => onMonthChange(today.slice(0, 7))}>
            오늘
          </button>
        )}
      </div>
      <div className="cal-grid" role="grid">
        {WEEK.map((w, i) => (
          <span key={w} className={`cal-week ${i === 0 ? 'sun' : ''} ${i === 6 ? 'sat' : ''}`} role="columnheader">
            {w}
          </span>
        ))}
        {cells.map((ymd, i) =>
          ymd ? (
            <button
              key={ymd}
              type="button"
              className={`cal-day ${ymd === today ? 'is-today' : ''} ${ymd === selected ? 'is-selected' : ''} ${
                i % 7 === 0 ? 'sun' : ''
              }`}
              aria-pressed={ymd === selected}
              aria-label={`${Number(ymd.slice(5, 7))}월 ${Number(ymd.slice(8))}일`}
              onClick={() => onSelect && onSelect(ymd === selected ? null : ymd)}
            >
              <span className="cal-num">{Number(ymd.slice(8))}</span>
              {renderMarker && <span className="cal-mark">{renderMarker(ymd)}</span>}
            </button>
          ) : (
            <span key={`blank-${i}`} className="cal-blank" />
          )
        )}
      </div>
    </div>
  );
}
