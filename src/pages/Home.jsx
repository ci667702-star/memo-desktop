import { useEffect, useState } from 'react';
import { useApp } from '../AppContext';
import { useFeedback } from '../components/Feedback';
import { PixelArt, MoodIcon, Icon } from '../components/Pixel';
import { Calendar } from '../components/Calendar';
import { CHARACTERS } from '../assets/sprites';
import { quoteFor } from '../assets/quotes';
import { api } from '../services/api';
import { fmtLong, fmtDate, fmtStamp, pad, thisMonth, todayYmd } from '../lib/date';

function useClock() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(t);
  }, []);
  return now;
}

function greeting(hour, nickname) {
  const who = nickname ? `${nickname}님, ` : '';
  if (hour < 5) return `${who}조용한 새벽이에요. 무리하지 말아요.`;
  if (hour < 11) return `${who}좋은 아침이에요.`;
  if (hour < 17) return `${who}오후도 천천히 해 봐요.`;
  if (hour < 21) return `${who}오늘 하루는 어땠나요?`;
  return `${who}하루를 정리할 시간이에요.`;
}

const randomIndex = (except) => {
  let i = Math.floor(Math.random() * CHARACTERS.length);
  if (i === except) i = (i + 1) % CHARACTERS.length;
  return i;
};

export default function Home() {
  const { navigate, settings } = useApp();
  const { notifyError } = useFeedback();
  const now = useClock();
  const [charIdx, setCharIdx] = useState(() => randomIndex(-1));
  const [quoteOffset, setQuoteOffset] = useState(0);
  const [stats, setStats] = useState(null);
  const [memos, setMemos] = useState([]);
  const [diaries, setDiaries] = useState([]);
  const [month, setMonth] = useState(thisMonth());
  const [marks, setMarks] = useState({ todos: {}, diaries: {} });
  const today = todayYmd();

  useEffect(() => {
    Promise.all([api.todo.stats(today), api.memo.recent(4), api.diary.recent(3)])
      .then(([s, m, d]) => {
        setStats(s);
        setMemos(m);
        setDiaries(d);
      })
      .catch(notifyError);
  }, [today, notifyError]);

  useEffect(() => {
    Promise.all([api.todo.calendar(month), api.diary.calendar(month)])
      .then(([t, d]) => {
        setMarks({
          todos: Object.fromEntries(t.map((x) => [x.date, x])),
          diaries: Object.fromEntries(d.map((x) => [x.date, x])),
        });
      })
      .catch(notifyError);
  }, [month, notifyError]);

  const char = CHARACTERS[charIdx];
  const pct = stats && stats.todayTotal ? stats.todayDone / stats.todayTotal : 0;
  const blocks = Array.from({ length: 10 }, (_, i) => i < Math.round(pct * 10));

  return (
    <div className="home">
      <section className="home-hero">
        <div className="hero-text">
          <p className="hero-date">{fmtLong(now)}</p>
          <p className="hero-clock" aria-label={`현재 시각 ${now.getHours()}시 ${now.getMinutes()}분`}>
            <span>{pad(now.getHours())}</span>
            <span className="hero-colon">:</span>
            <span>{pad(now.getMinutes())}</span>
            <small>{pad(now.getSeconds())}</small>
          </p>
          <p className="hero-hello">{greeting(now.getHours(), settings.nickname)}</p>
          <div className="hero-actions">
            <button type="button" className="btn btn-invert" onClick={() => navigate('memo', { compose: true })}>
              <Icon name="memo" /> 새 메모
            </button>
            <button type="button" className="btn btn-on-field" onClick={() => navigate('todo', { compose: true })}>
              <Icon name="todo" /> 할 일 추가
            </button>
            <button type="button" className="btn btn-on-field" onClick={() => navigate('diary', { compose: true })}>
              <Icon name="diary" /> 오늘 일기 쓰기
            </button>
          </div>
        </div>
        <div className="hero-sky">
          <span className="sky" aria-hidden="true" />
          <PixelArt grid={char.grid} size={168} className="hero-char" title={char.name} key={char.id} />
          <div className="hero-bubble">
            <b>{char.name}</b>
            <span>{char.line}</span>
          </div>
          <button type="button" className="hero-swap" onClick={() => setCharIdx((i) => randomIndex(i))}>
            다른 친구 부르기
          </button>
        </div>
      </section>

      <section className="home-grid">
        <article className="win win-today">
          <h2 className="win-bar">오늘의 할 일</h2>
          <div className="win-body">
            {stats && stats.todayTotal > 0 ? (
              <>
                <p className="today-count">
                  <b>{stats.todayDone}</b>
                  <span>/ {stats.todayTotal} 완료</span>
                </p>
                <div className="pixel-progress" role="progressbar" aria-valuenow={Math.round(pct * 100)} aria-valuemin={0} aria-valuemax={100}>
                  {blocks.map((on, i) => (
                    <i key={i} className={on ? 'on' : ''} />
                  ))}
                </div>
              </>
            ) : (
              <p className="today-empty">오늘 마감인 할 일이 없어요.</p>
            )}
            {stats && (
              <ul className="today-meta">
                <li>
                  남은 할 일 <b>{stats.activeTotal}</b>
                </li>
                <li>
                  완료한 할 일 <b>{stats.doneTotal}</b>
                </li>
                {stats.overdue > 0 && (
                  <li className="is-warn">
                    마감 지남 <b>{stats.overdue}</b>
                  </li>
                )}
              </ul>
            )}
            <button type="button" className="btn btn-small" onClick={() => navigate('todo', { date: today })}>
              오늘 할 일 보기
            </button>
          </div>
        </article>

        <article className="win win-cal">
          <h2 className="win-bar">이번 달</h2>
          <div className="win-body">
            <Calendar
              month={month}
              onMonthChange={setMonth}
              compact
              onSelect={(ymd) => ymd && navigate('todo', { date: ymd })}
              renderMarker={(ymd) => (
                <>
                  {marks.diaries[ymd] && <MoodIcon mood={marks.diaries[ymd].mood} size={10} withTitle={false} />}
                  {marks.todos[ymd] && <i className={`cal-dot ${marks.todos[ymd].done === marks.todos[ymd].total ? 'is-done' : ''}`} />}
                </>
              )}
            />
            <p className="cal-legend">
              <i className="cal-dot" /> 할 일 <i className="cal-dot is-done" /> 모두 완료 · 얼굴은 그날의 일기
            </p>
          </div>
        </article>

        <article className="win win-quote">
          <h2 className="win-bar">오늘의 한 줄</h2>
          <div className="win-body xerox">
            <p className="quote">{quoteFor(now, quoteOffset)}</p>
            <button type="button" className="btn btn-small btn-ghost-light" onClick={() => setQuoteOffset((o) => o + 1)}>
              다른 문장 보기
            </button>
          </div>
        </article>

        <article className="win win-memos">
          <h2 className="win-bar">최근 메모</h2>
          <div className="win-body">
            {memos.length === 0 ? (
              <p className="win-empty">아직 메모가 없어요.</p>
            ) : (
              <ul className="recent-list">
                {memos.map((m) => (
                  <li key={m.id}>
                    <button type="button" onClick={() => navigate('memo', { openId: m.id })}>
                      {m.isLocked ? (
                        <span className="recent-locked">
                          <Icon name="lock" size={12} /> 잠긴 메모
                          <span className="redacted-inline" aria-hidden="true" />
                        </span>
                      ) : (
                        <span className="recent-title">{m.title}</span>
                      )}
                      <span className="recent-date">{fmtStamp(m.updatedAt)}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </article>

        <article className="win win-diaries">
          <h2 className="win-bar">최근 일기</h2>
          <div className="win-body">
            {diaries.length === 0 ? (
              <p className="win-empty">아직 일기가 없어요.</p>
            ) : (
              <ul className="recent-list">
                {diaries.map((d) => (
                  <li key={d.id}>
                    <button type="button" onClick={() => navigate('diary', { openId: d.id })}>
                      <MoodIcon mood={d.mood} size={16} />
                      <span className="recent-title">{d.title}</span>
                      <span className="recent-date">{fmtDate(d.entryDate)}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </article>
      </section>
    </div>
  );
}
