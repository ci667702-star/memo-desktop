import { useCallback, useEffect, useRef, useState } from 'react';
import { useShortcut } from '../AppContext';
import { useFeedback } from '../components/Feedback';
import { Card, SearchInput } from '../components/Card';
import { Calendar } from '../components/Calendar';
import { Icon } from '../components/Icon';
import { useLatestCallback, useLatestOnly } from '../hooks/useLatestCallback';
import { useUnsavedGuard } from '../hooks/useUnsavedGuard';
import { api } from '../services/api';
import { dueLabel, fmtDate, thisMonth, todayYmd } from '../lib/date';

const STATUS = [
  { value: 'all', label: '전체' },
  { value: 'active', label: '진행 중' },
  { value: 'done', label: '완료' },
  { value: 'today', label: '오늘' },
];
const PRIORITIES = [
  { value: 'HIGH', label: '중요' },
  { value: 'NORMAL', label: '보통' },
  { value: 'LOW', label: '낮음' },
];

function PriorityPicker({ value, onChange }) {
  return (
    <div className="prio-pick" role="radiogroup" aria-label="중요도">
      {PRIORITIES.map((p) => (
        <button
          key={p.value}
          type="button"
          role="radio"
          aria-checked={value === p.value}
          className={`chip ${value === p.value ? 'is-on' : ''}`}
          onClick={() => onChange(p.value)}
        >
          <span className={`dot dot-xs p-${p.value}`} aria-hidden="true" /> {p.label}
        </button>
      ))}
    </div>
  );
}

/** The row turns into an edit form in place (like "Edit my todos" in the reference). */
function EditRow({ todo, onDone, onCancel }) {
  const [form, setForm] = useState(() => ({
    title: todo.title,
    description: todo.description,
    dueDate: todo.dueDate || '',
    priority: todo.priority,
    category: todo.category,
  }));
  const [error, setError] = useState('');
  const initial = useRef(form);
  useUnsavedGuard(JSON.stringify(form) !== JSON.stringify(initial.current));
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));

  const submit = async (e) => {
    e.preventDefault();
    if (!form.title.trim()) return setError('할 일을 적어 주세요.');
    try {
      await api.todo.update(todo.id, { ...form, dueDate: form.dueDate || null });
      onDone();
    } catch (err) {
      setError(err.message);
    }
  };

  return (
    <li className="row row-edit">
      <span className={`dot p-${form.priority}`} aria-hidden="true" />
      <form
        className="edit-form"
        onSubmit={submit}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            e.stopPropagation();
            onCancel();
          }
        }}
      >
        <input className="input" value={form.title} onChange={(e) => set('title', e.target.value)} maxLength={200} aria-label="할 일" autoFocus />
        <div className="edit-grid">
          <input className="input" type="date" value={form.dueDate} onChange={(e) => set('dueDate', e.target.value)} aria-label="마감일" />
          <input className="input" value={form.category} onChange={(e) => set('category', e.target.value)} maxLength={30} placeholder="카테고리" aria-label="카테고리" />
        </div>
        <PriorityPicker value={form.priority} onChange={(v) => set('priority', v)} />
        <input className="input" value={form.description} onChange={(e) => set('description', e.target.value)} maxLength={2000} placeholder="메모 (선택)" aria-label="설명" />
        {error && <span className="field-error">{error}</span>}
        <div className="form-actions">
          <button type="button" className="pill pill-sm" onClick={onCancel}>
            취소
          </button>
          <button type="submit" className="pill pill-sm pill-primary">
            저장
          </button>
        </div>
      </form>
      <span />
    </li>
  );
}

export default function Todo({ params }) {
  const { notify, notifyError } = useFeedback();
  const [status, setStatus] = useState(params.status || 'all');
  const [date, setDate] = useState(null);
  const [category, setCategory] = useState('');
  const [query, setQuery] = useState('');
  const [debounced, setDebounced] = useState('');
  const [items, setItems] = useState(null);
  const [categories, setCategories] = useState([]);
  const [draft, setDraft] = useState('');
  const [editing, setEditing] = useState(null);
  const [picker, setPicker] = useState(false);
  const [month, setMonth] = useState(thisMonth());
  const [marks, setMarks] = useState({});
  const addRef = useRef(null);
  const searchRef = useRef(null);
  const isLatest = useLatestOnly();
  const today = todayYmd();

  useEffect(() => {
    const t = setTimeout(() => setDebounced(query.trim()), 200);
    return () => clearTimeout(t);
  }, [query]);

  const load = useCallback(async () => {
    const latest = isLatest();
    const filters = { status: status === 'today' ? 'all' : status, category, query: debounced };
    const day = status === 'today' ? today : date;
    if (day) filters.date = day;
    const [list, cats] = await Promise.all([api.todo.list(filters), api.todo.categories()]);
    if (!latest()) return;
    setItems(list);
    setCategories(cats);
  }, [status, date, category, debounced, today, isLatest]);
  useEffect(() => {
    load().catch(notifyError);
  }, [load, notifyError]);
  const reload = useLatestCallback(() => load().catch(notifyError));

  useEffect(() => {
    if (!picker) return;
    api.todo
      .calendar(month)
      .then((rows) => setMarks(Object.fromEntries(rows.map((r) => [r.date, r]))))
      .catch(notifyError);
  }, [picker, month, notifyError]);

  useEffect(() => {
    if (params.compose) addRef.current?.focus();
  }, [params.compose]);

  useShortcut('new', () => addRef.current?.focus());
  useShortcut('find', () => searchRef.current?.focus());

  const add = async (e) => {
    e.preventDefault();
    const title = draft.trim();
    if (!title) return;
    try {
      await api.todo.create({ title, dueDate: (status === 'today' ? today : date) || today, category: category || undefined });
      setDraft('');
      reload();
    } catch (err) {
      notifyError(err);
    }
  };

  const toggle = async (t) => {
    try {
      await api.todo.toggle(t.id);
      reload();
    } catch (err) {
      notifyError(err);
    }
  };

  const remove = async (t) => {
    try {
      await api.todo.remove(t.id);
      reload();
      notify({
        message: `"${t.title}"을(를) 지웠습니다.`,
        action: { label: '되돌리기', onClick: () => api.trash.restore('todo', t.id).then(() => reload()).catch(notifyError) },
      });
    } catch (err) {
      notifyError(err);
    }
  };

  const doneCount = items ? items.filter((t) => t.isCompleted).length : 0;
  const filtered = Boolean(date || category || debounced || status !== 'all');

  return (
    <div className="list-page">
      <div className="page-tools">
        <div className="pill-group" role="radiogroup" aria-label="상태">
          {STATUS.map((s) => (
            <button
              key={s.value}
              type="button"
              role="radio"
              aria-checked={status === s.value}
              className={`pill pill-sm ${status === s.value ? 'is-on' : ''}`}
              onClick={() => {
                setStatus(s.value);
                if (s.value === 'today') setDate(null);
              }}
            >
              {s.label}
            </button>
          ))}
        </div>
        <span className="topbar-spacer" />
        <div className="pop-wrap">
          <button type="button" className={`pill pill-sm ${date ? 'is-on' : ''}`} onClick={() => setPicker((p) => !p)} aria-expanded={picker}>
            <Icon name="filter" size={15} /> {date ? fmtDate(date) : '날짜'}
          </button>
          {picker && (
            <div className="popover" role="dialog" aria-label="날짜 고르기">
              <Calendar
                month={month}
                onMonthChange={setMonth}
                selected={date}
                onSelect={(d) => {
                  setDate(d);
                  if (d && status === 'today') setStatus('all');
                  setPicker(false);
                }}
                renderMarker={(ymd) =>
                  marks[ymd] && <i className="mini-dot" style={{ background: marks[ymd].done === marks[ymd].total ? 'var(--green)' : 'var(--yellow)' }} />
                }
              />
              {date && (
                <button
                  type="button"
                  className="link-btn"
                  onClick={() => {
                    setDate(null);
                    setPicker(false);
                  }}
                >
                  날짜 조건 지우기
                </button>
              )}
            </div>
          )}
        </div>
        <select className="select select-sm" value={category} onChange={(e) => setCategory(e.target.value)} aria-label="카테고리">
          <option value="">모든 카테고리</option>
          {categories.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
        <div className="tool-search">
          <SearchInput value={query} onChange={setQuery} inputRef={searchRef} placeholder="할 일 찾기…" label="할 일 찾기" />
        </div>
      </div>

      <Card
        title="할 일"
        className="todo-card"
        right={
          <form onSubmit={add} style={{ width: '100%' }}>
            <input ref={addRef} className="input" value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="할 일 추가… (Enter)" aria-label="할 일 추가" maxLength={200} />
          </form>
        }
        footer={<span className="muted">{items ? `${items.length}개 · 완료 ${doneCount}개 · 동그라미를 누르면 완료돼요` : ''}</span>}
      >
        {items && items.length === 0 ? (
          <div className="empty">
            <p className="empty-title">{filtered ? '조건에 맞는 할 일이 없어요' : '할 일을 추가해 보세요'}</p>
            <p>오른쪽 위 칸에 적고 Enter를 누르면 바로 추가돼요.</p>
          </div>
        ) : (
          <ul className="rows">
            {(items || []).map((t) =>
              editing === t.id ? (
                <EditRow
                  key={t.id}
                  todo={t}
                  onCancel={() => setEditing(null)}
                  onDone={() => {
                    setEditing(null);
                    reload();
                  }}
                />
              ) : (
                <li key={t.id} className={`row todo-row ${t.isCompleted ? 'is-done' : ''}`}>
                  <button
                    type="button"
                    className={`dot p-${t.priority}`}
                    onClick={() => toggle(t)}
                    aria-pressed={t.isCompleted}
                    aria-label={`${t.title} ${t.isCompleted ? '완료 취소' : '완료'}`}
                  >
                    {t.isCompleted && <Icon name="check" size={13} />}
                  </button>
                  <div className="row-main" onDoubleClick={() => setEditing(t.id)}>
                    <div className="row-title">{t.title}</div>
                    <div className={`row-sub ${!t.isCompleted && t.dueDate && t.dueDate < today ? 'danger-text' : ''}`}>
                      {t.dueDate ? `${fmtDate(t.dueDate)} · ${dueLabel(t.dueDate, today)}` : '마감 없음'} · {t.category}
                      {t.description ? ` · ${t.description}` : ''}
                    </div>
                  </div>
                  <div className="row-tools">
                    <button type="button" className="icon-btn" onClick={() => setEditing(t.id)} aria-label={`${t.title} 고치기`} title="고치기">
                      <Icon name="pencil" />
                    </button>
                    <button type="button" className="icon-btn danger" onClick={() => remove(t)} aria-label={`${t.title} 지우기`} title="지우기">
                      <Icon name="trash" />
                    </button>
                  </div>
                </li>
              )
            )}
          </ul>
        )}
      </Card>
    </div>
  );
}
