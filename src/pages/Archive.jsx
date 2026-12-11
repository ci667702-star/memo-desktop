import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useApp, useShortcut } from '../AppContext';
import { useFeedback } from '../components/Feedback';
import { Icon, MoodIcon } from '../components/Pixel';
import { EmptyState, PageHead, Segmented } from '../components/Bits';
import { api } from '../services/api';
import { fmtStamp, monthLabel, parseYmd, WEEK } from '../lib/date';

const TYPE_OPTIONS = [
  { value: 'all', label: '전체' },
  { value: 'memo', label: '메모' },
  { value: 'diary', label: '일기' },
  { value: 'todo', label: '완료한 할 일' },
];
const KIND_LABEL = { memo: '메모', diary: '일기', todo: '할 일' };
const KIND_ICON = { memo: 'memo', diary: 'diary', todo: 'todo' };

function Records() {
  const { navigate } = useApp();
  const { notifyError } = useFeedback();
  const [type, setType] = useState('all');
  const [month, setMonth] = useState('');
  const [months, setMonths] = useState([]);
  const [queryInput, setQueryInput] = useState('');
  const [query, setQuery] = useState('');
  const [items, setItems] = useState(null);
  const searchRef = useRef(null);

  useEffect(() => {
    api.archive.months().then(setMonths).catch(notifyError);
  }, [notifyError]);
  useEffect(() => {
    let alive = true;
    api.archive
      .list({ type, month: month || null, query })
      .then((list) => alive && setItems(list))
      .catch(notifyError);
    return () => {
      alive = false;
    };
  }, [type, month, query, notifyError]);
  useEffect(() => {
    const t = setTimeout(() => setQuery(queryInput.trim()), 200);
    return () => clearTimeout(t);
  }, [queryInput]);
  useShortcut('find', () => searchRef.current?.focus());

  const groups = useMemo(() => {
    const out = [];
    for (const item of items || []) {
      const m = item.day.slice(0, 7);
      let g = out[out.length - 1];
      if (!g || g.month !== m) out.push((g = { month: m, days: [] }));
      let d = g.days[g.days.length - 1];
      if (!d || d.day !== item.day) g.days.push((d = { day: item.day, items: [] }));
      d.items.push(item);
    }
    return out;
  }, [items]);

  const open = (item) => {
    if (item.kind === 'memo') navigate('memo', { openId: item.id });
    else if (item.kind === 'diary') navigate('diary', { openId: item.id });
    else navigate('todo', { status: 'done' });
  };

  return (
    <>
      <div className="filter-bar">
        <Segmented value={type} onChange={setType} options={TYPE_OPTIONS} label="기록 종류" />
        <select value={month} onChange={(e) => setMonth(e.target.value)} aria-label="월 선택">
          <option value="">모든 달</option>
          {months.map((m) => (
            <option key={m.month} value={m.month}>
              {monthLabel(m.month)} ({m.count})
            </option>
          ))}
        </select>
        <div className="search search-small">
          <Icon name="search" size={12} />
          <input ref={searchRef} type="search" value={queryInput} onChange={(e) => setQueryInput(e.target.value)} placeholder="기록 찾기" aria-label="기록 검색" />
        </div>
      </div>
      {query && <p className="list-note">잠긴 메모는 암호화되어 있어 검색 결과에 나오지 않습니다.</p>}

      {items && items.length === 0 ? (
        <EmptyState character="floppy" title={query || month || type !== 'all' ? '조건에 맞는 기록이 없어요.' : '아직 보관된 기록이 없어요.'}>
          메모와 일기, 완료한 할 일이 날짜순으로 이곳에 쌓여요.
        </EmptyState>
      ) : (
        <div className="dir">
          {groups.map((g) => (
            <section key={g.month} className="dir-month">
              <h2 className="dir-month-head">
                <span className="dir-path">A:\ARCHIVE\{g.month.replace('-', '\\')}</span>
                <span>{monthLabel(g.month)}</span>
                <span className="dir-count">{g.days.reduce((n, d) => n + d.items.length, 0)}개의 기록</span>
              </h2>
              {g.days.map((d) => {
                const date = parseYmd(d.day);
                return (
                  <div key={d.day} className="dir-day">
                    <div className="dir-date">
                      <b>{date.getDate()}</b>
                      <small>{WEEK[date.getDay()]}</small>
                    </div>
                    <ul className="dir-items">
                      {d.items.map((item) => (
                        <li key={`${item.kind}-${item.id}`}>
                          <button type="button" className={`dir-item kind-${item.kind}`} onClick={() => open(item)}>
                            <span className="dir-kind">
                              <Icon name={item.locked ? 'lock' : KIND_ICON[item.kind]} size={12} />
                              {KIND_LABEL[item.kind]}
                            </span>
                            {item.locked ? (
                              <span className="dir-title is-locked">
                                잠긴 메모 <span className="redacted-inline" aria-hidden="true" />
                              </span>
                            ) : (
                              <span className="dir-title">
                                {item.kind === 'diary' && <MoodIcon mood={item.mood} size={14} withTitle={false} />}
                                {item.title}
                              </span>
                            )}
                            <span className="dir-excerpt">{item.locked ? '' : item.excerpt}</span>
                            <span className="dir-time">{fmtStamp(item.time).slice(11)}</span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  </div>
                );
              })}
            </section>
          ))}
        </div>
      )}
    </>
  );
}

function Trash({ onCount }) {
  const { settings } = useApp();
  const { notify, notifyError, confirm } = useFeedback();
  const [items, setItems] = useState(null);

  const load = useCallback(
    () =>
      api.trash
        .list()
        .then((list) => {
          setItems(list);
          onCount(list.length);
        })
        .catch(notifyError),
    [notifyError, onCount]
  );
  useEffect(() => {
    load();
  }, [load]);

  const restore = async (item) => {
    try {
      await api.trash.restore(item.kind, item.id);
      notify(`${KIND_LABEL[item.kind]}을(를) 되살렸습니다.`);
      load();
    } catch (err) {
      notifyError(err);
    }
  };

  const purge = async (item) => {
    const ok = await confirm({
      title: '영구 삭제',
      message: '이 항목을 완전히 지웁니다. 지운 뒤에는 되살릴 수 없습니다.',
      confirmLabel: '영구 삭제',
      danger: true,
    });
    if (!ok) return;
    try {
      await api.trash.purge(item.kind, item.id);
      notify('완전히 삭제했습니다.');
      load();
    } catch (err) {
      notifyError(err);
    }
  };

  const empty = async () => {
    const ok = await confirm({
      title: '휴지통 비우기',
      message: `휴지통에 있는 ${items.length}개 항목을 모두 완전히 지웁니다. 되살릴 수 없습니다.`,
      confirmLabel: '모두 영구 삭제',
      danger: true,
    });
    if (!ok) return;
    try {
      const n = await api.trash.empty();
      notify(`${n}개 항목을 완전히 삭제했습니다.`);
      load();
    } catch (err) {
      notifyError(err);
    }
  };

  return (
    <>
      <div className="trash-head">
        <p>
          지운 메모, 할 일, 일기는 {settings.trashRetentionDays}일 동안 이곳에 보관된 뒤 자동으로 사라집니다. 보관 기간은 설정에서 바꿀 수 있어요.
        </p>
        <button type="button" className="btn btn-danger" onClick={empty} disabled={!items || !items.length}>
          <Icon name="trash" /> 휴지통 비우기
        </button>
      </div>
      {items && items.length === 0 ? (
        <EmptyState character="boo" title="휴지통이 비어 있어요." />
      ) : (
        <ul className="trash-list">
          {(items || []).map((item) => (
            <li key={`${item.kind}-${item.id}`} className="trash-row">
              <span className="dir-kind">
                <Icon name={item.locked ? 'lock' : KIND_ICON[item.kind]} size={12} />
                {KIND_LABEL[item.kind]}
              </span>
              <span className="trash-title">{item.locked ? '잠긴 메모' : item.title}</span>
              <span className="trash-when">{fmtStamp(item.deletedAt)} 삭제</span>
              <span className={`trash-left ${item.daysLeft <= 3 ? 'is-soon' : ''}`}>{item.daysLeft}일 후 자동 삭제</span>
              <button type="button" className="btn btn-small" onClick={() => restore(item)}>
                <Icon name="restore" size={11} /> 되살리기
              </button>
              <button type="button" className="btn btn-small btn-danger-ghost" onClick={() => purge(item)}>
                영구 삭제
              </button>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

export default function Archive() {
  const [tab, setTab] = useState('records');
  const [trashCount, setTrashCount] = useState(null);
  const { notifyError } = useFeedback();

  useEffect(() => {
    api.trash.list().then((l) => setTrashCount(l.length)).catch(notifyError);
  }, [notifyError]);

  return (
    <div className="archive-page">
      <PageHead word="Archive" title="기록 보관소">
        <div className="tabs" role="tablist" aria-label="보관소 보기">
          <button type="button" role="tab" aria-selected={tab === 'records'} className={tab === 'records' ? 'is-on' : ''} onClick={() => setTab('records')}>
            날짜별 기록
          </button>
          <button type="button" role="tab" aria-selected={tab === 'trash'} className={tab === 'trash' ? 'is-on' : ''} onClick={() => setTab('trash')}>
            휴지통{trashCount ? ` (${trashCount})` : ''}
          </button>
        </div>
      </PageHead>
      <div className="archive-body">{tab === 'records' ? <Records /> : <Trash onCount={setTrashCount} />}</div>
    </div>
  );
}
