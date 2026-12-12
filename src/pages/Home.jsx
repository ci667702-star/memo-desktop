import { useCallback, useEffect, useState } from 'react';
import { useApp, useShortcut } from '../AppContext';
import { useFeedback } from '../components/Feedback';
import { Card } from '../components/Card';
import { Icon } from '../components/Icon';
import { api } from '../services/api';
import { fmtStamp, todayYmd } from '../lib/date';

const PRIORITY_LABEL = { HIGH: '중요', NORMAL: '보통', LOW: '낮음' };

function TodayTodos() {
  const { navigate } = useApp();
  const { notifyError } = useFeedback();
  const [items, setItems] = useState(null);
  const [overdue, setOverdue] = useState(0);
  const [draft, setDraft] = useState('');
  const today = todayYmd();

  const load = useCallback(
    () =>
      Promise.all([api.todo.list({ date: today }), api.todo.stats(today)])
        .then(([list, stats]) => {
          setItems(list);
          setOverdue(stats.overdue);
        })
        .catch(notifyError),
    [today, notifyError]
  );
  useEffect(() => {
    load();
  }, [load]);

  const add = async (e) => {
    e.preventDefault();
    const title = draft.trim();
    if (!title) return;
    try {
      await api.todo.create({ title, dueDate: today });
      setDraft('');
      load();
    } catch (err) {
      notifyError(err);
    }
  };

  const toggle = async (t) => {
    try {
      await api.todo.toggle(t.id);
      load();
    } catch (err) {
      notifyError(err);
    }
  };

  const done = items ? items.filter((t) => t.isCompleted).length : 0;
  return (
    <Card
      title="오늘 할 일"
      className="home-card"
      right={
        <form onSubmit={add} style={{ width: '100%' }}>
          <input
            className="input"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder="오늘 할 일 추가…"
            aria-label="오늘 할 일 추가"
          />
        </form>
      }
      footer={
        <>
          <span className="muted">{items ? `${items.length}개 중 ${done}개 완료` : ''}</span>
          <span className="topbar-spacer" />
          {overdue > 0 && (
            <button type="button" className="link-btn danger-text" onClick={() => navigate('todo', { status: 'active' })}>
              마감 지난 일 {overdue}개
            </button>
          )}
          <button type="button" className="link-btn" onClick={() => navigate('todo')}>
            할 일 전체 보기
          </button>
        </>
      }
    >
      {items && items.length === 0 ? (
        <div className="empty">
          <p className="empty-title">오늘 마감인 할 일이 없어요</p>
          <p>위 칸에 적고 Enter를 누르면 오늘 할 일로 추가됩니다.</p>
        </div>
      ) : (
        <ul className="rows">
          {(items || []).map((t) => (
            <li key={t.id} className={`row ${t.isCompleted ? 'is-done' : ''}`}>
              <button
                type="button"
                className={`dot p-${t.priority}`}
                onClick={() => toggle(t)}
                aria-pressed={t.isCompleted}
                aria-label={`${t.title} ${t.isCompleted ? '완료 취소' : '완료'}`}
              >
                {t.isCompleted && <Icon name="check" size={13} />}
              </button>
              <div className="row-main">
                <div className="row-title">{t.title}</div>
                <div className="row-sub">
                  {PRIORITY_LABEL[t.priority]} · {t.category}
                </div>
              </div>
              <span />
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

function RecentMemos() {
  const { navigate } = useApp();
  const { notifyError } = useFeedback();
  const [items, setItems] = useState(null);

  useEffect(() => {
    api.memo.recent(12).then(setItems).catch(notifyError);
  }, [notifyError]);

  useShortcut('new', () => navigate('memo', { compose: true }));

  return (
    <Card
      title="최근 메모"
      className="home-card"
      right={
        <button type="button" className="pill" onClick={() => navigate('memo', { compose: true })}>
          <Icon name="plus" size={14} /> 새 메모
        </button>
      }
      footer={
        <>
          <span className="topbar-spacer" />
          <button type="button" className="link-btn" onClick={() => navigate('memo')}>
            메모 전체 보기
          </button>
        </>
      }
    >
      {items && items.length === 0 ? (
        <div className="empty">
          <p className="empty-title">아직 메모가 없어요</p>
          <button type="button" className="pill" onClick={() => navigate('memo', { compose: true })}>
            첫 메모 쓰기
          </button>
        </div>
      ) : (
        <ul className="rows">
          {(items || []).map((m) => (
            <li key={m.id} className="row recent-memo">
              <span className="dot plain" aria-hidden="true">
                {m.isLocked && <Icon name="lock" size={11} />}
              </span>
              <button type="button" className="row-main row-button" onClick={() => navigate('memo', { openId: m.id })}>
                <div className="row-title">{m.isLocked ? '잠긴 메모' : m.title}</div>
                <div className="row-sub">{m.isLocked ? '비밀번호를 넣어야 볼 수 있어요' : m.preview || '내용 없음'}</div>
              </button>
              <span className="row-time">{fmtStamp(m.updatedAt)}</span>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

export default function Home() {
  return (
    <div className="home pane-split">
      <TodayTodos />
      <RecentMemos />
    </div>
  );
}
