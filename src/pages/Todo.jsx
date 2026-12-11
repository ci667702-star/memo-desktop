import { useCallback, useEffect, useRef, useState } from 'react';
import { useApp, useShortcut } from '../AppContext';
import { useFeedback } from '../components/Feedback';
import { Icon } from '../components/Pixel';
import { Calendar } from '../components/Calendar';
import { Modal } from '../components/Modal';
import { EmptyState, Field, PageHead, Segmented } from '../components/Bits';
import { api } from '../services/api';
import { useLatestCallback, useLatestOnly } from '../hooks/useLatestCallback';
import { useUnsavedGuard } from '../hooks/useUnsavedGuard';
import { dueLabel, fmtDate, thisMonth, todayYmd } from '../lib/date';

const PRIORITY_OPTIONS = [
  { value: 'HIGH', label: 'HIGH' },
  { value: 'NORMAL', label: 'NORMAL' },
  { value: 'LOW', label: 'LOW' },
];
const STATUS_OPTIONS = [
  { value: 'all', label: '전체' },
  { value: 'active', label: '진행 중' },
  { value: 'done', label: '완료' },
];
const ANIM_MS = 560;

function TodoEditModal({ todo, categories, onClose, onSaved }) {
  const [initial] = useState(() => ({
    title: todo.title,
    description: todo.description,
    dueDate: todo.dueDate || '',
    priority: todo.priority,
    category: todo.category,
  }));
  const [form, setForm] = useState(initial);
  useUnsavedGuard(JSON.stringify(form) !== JSON.stringify(initial));
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));

  const submit = async (e) => {
    e?.preventDefault();
    if (!form.title.trim()) return setError('할 일을 입력해 주세요.');
    setBusy(true);
    try {
      await api.todo.update(todo.id, { ...form, dueDate: form.dueDate || null });
      onSaved();
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };

  return (
    <Modal
      title="할 일 고치기"
      onClose={onClose}
      busy={busy}
      footer={
        <>
          <button type="button" className="btn" onClick={onClose} disabled={busy}>
            취소
          </button>
          <button type="button" className="btn btn-primary" onClick={submit} disabled={busy}>
            저장
          </button>
        </>
      }
    >
      <form className="form-grid" onSubmit={submit}>
        <Field label="할 일" error={error} className="span-2">
          <input value={form.title} maxLength={200} onChange={(e) => set('title', e.target.value)} data-autofocus />
        </Field>
        <Field label="설명" className="span-2">
          <textarea rows={4} value={form.description} maxLength={2000} onChange={(e) => set('description', e.target.value)} />
        </Field>
        <Field label="마감일">
          <input type="date" value={form.dueDate} onChange={(e) => set('dueDate', e.target.value)} />
        </Field>
        <Field label="카테고리">
          <input list="todo-categories-edit" value={form.category} maxLength={30} onChange={(e) => set('category', e.target.value)} />
          <datalist id="todo-categories-edit">
            {categories.map((c) => (
              <option key={c} value={c} />
            ))}
          </datalist>
        </Field>
        <div className="field span-2">
          <span className="field-label">우선순위</span>
          <Segmented value={form.priority} onChange={(v) => set('priority', v)} options={PRIORITY_OPTIONS} label="우선순위" />
        </div>
      </form>
    </Modal>
  );
}

export default function Todo({ params }) {
  const { notify, notifyError, confirm } = useFeedback();
  const today = todayYmd();
  const [status, setStatus] = useState(params.status || 'all');
  const [date, setDate] = useState(params.date || null);
  const [category, setCategory] = useState('');
  const [queryInput, setQueryInput] = useState('');
  const [query, setQuery] = useState('');
  const [list, setList] = useState(null);
  const [stats, setStats] = useState(null);
  const [categories, setCategories] = useState([]);
  const [month, setMonth] = useState((params.date || today).slice(0, 7) || thisMonth());
  const [marks, setMarks] = useState({});
  const [anim, setAnim] = useState({});
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState({ title: '', dueDate: params.date || today, priority: 'NORMAL', category: '' });
  const [formError, setFormError] = useState('');
  const titleRef = useRef(null);
  const searchRef = useRef(null);

  const isLatest = useLatestOnly();
  const loadList = useCallback(() => {
    const current = isLatest();
    return api.todo.list({ status, date, category, query }).then((items) => current() && setList(items));
  }, [status, date, category, query, isLatest]);
  const loadSide = useCallback(
    () =>
      Promise.all([api.todo.stats(today), api.todo.categories(), api.todo.calendar(month)]).then(([s, c, cal]) => {
        setStats(s);
        setCategories(c);
        setMarks(Object.fromEntries(cal.map((x) => [x.date, x])));
      }),
    [today, month]
  );
  const reload = useLatestCallback(() => Promise.all([loadList(), loadSide()]).catch(notifyError));

  useEffect(() => {
    loadList().catch(notifyError);
  }, [loadList, notifyError]);
  useEffect(() => {
    loadSide().catch(notifyError);
  }, [loadSide, notifyError]);
  useEffect(() => {
    const t = setTimeout(() => setQuery(queryInput.trim()), 200);
    return () => clearTimeout(t);
  }, [queryInput]);
  useEffect(() => {
    if (params.compose) titleRef.current?.focus();
  }, [params.compose]);

  useShortcut('new', () => titleRef.current?.focus());
  useShortcut('find', () => searchRef.current?.focus());

  const add = async (e) => {
    e.preventDefault();
    if (!form.title.trim()) {
      setFormError('할 일을 입력해 주세요.');
      titleRef.current?.focus();
      return;
    }
    try {
      await api.todo.create({ ...form, dueDate: form.dueDate || null });
      setForm((f) => ({ ...f, title: '' }));
      setFormError('');
      notify('할 일을 추가했습니다.');
      reload();
    } catch (err) {
      setFormError(err.message);
    }
  };

  const toggle = async (t) => {
    if (anim[t.id]) return;
    const next = !t.isCompleted;
    setAnim((a) => ({ ...a, [t.id]: next ? 'done' : 'undo' }));
    try {
      await api.todo.toggle(t.id, next);
    } catch (err) {
      notifyError(err);
    }
    setTimeout(() => {
      setAnim((a) => {
        const { [t.id]: _, ...rest } = a;
        return rest;
      });
      reload();
    }, ANIM_MS);
  };

  const remove = async (t) => {
    const ok = await confirm({
      title: '할 일 삭제',
      message: `‘${t.title}’을(를) 휴지통으로 옮길까요?`,
      confirmLabel: '휴지통으로',
      danger: true,
    });
    if (!ok) return;
    try {
      await api.todo.remove(t.id);
      reload();
      notify({
        message: '할 일을 휴지통으로 옮겼습니다.',
        action: {
          label: '되돌리기',
          onClick: () => api.trash.restore('todo', t.id).then(reload).then(() => notify('할 일을 되살렸습니다.')).catch(notifyError),
        },
      });
    } catch (err) {
      notifyError(err);
    }
  };

  const filtersActive = status !== 'all' || date || category || query;

  return (
    <div className="todo-page">
      <PageHead word="Todo" title="할 일">
        {stats && (
          <dl className="stat-strip">
            <div>
              <dt>오늘</dt>
              <dd>
                {stats.todayDone}/{stats.todayTotal}
              </dd>
            </div>
            <div>
              <dt>남은 일</dt>
              <dd>{stats.activeTotal}</dd>
            </div>
            <div>
              <dt>완료</dt>
              <dd>{stats.doneTotal}</dd>
            </div>
            {stats.overdue > 0 && (
              <div className="is-warn">
                <dt>마감 지남</dt>
                <dd>{stats.overdue}</dd>
              </div>
            )}
          </dl>
        )}
      </PageHead>

      <div className="todo-columns">
        <section className="todo-main">
          <form className="quick-add" onSubmit={add}>
            <div className="quick-add-row">
              <input
                ref={titleRef}
                className="quick-add-title"
                value={form.title}
                maxLength={200}
                placeholder="할 일을 적고 Enter"
                aria-label="새 할 일"
                aria-invalid={Boolean(formError)}
                onChange={(e) => {
                  setForm((f) => ({ ...f, title: e.target.value }));
                  if (formError) setFormError('');
                }}
              />
              <button type="submit" className="btn btn-primary">
                <Icon name="plus" /> 추가
              </button>
            </div>
            <div className="quick-add-row quick-add-opts">
              <label className="inline-field">
                마감일
                <input type="date" value={form.dueDate} onChange={(e) => setForm((f) => ({ ...f, dueDate: e.target.value }))} />
              </label>
              <Segmented
                value={form.priority}
                onChange={(v) => setForm((f) => ({ ...f, priority: v }))}
                options={PRIORITY_OPTIONS}
                label="우선순위"
              />
              <label className="inline-field">
                카테고리
                <input
                  list="todo-categories"
                  value={form.category}
                  maxLength={30}
                  placeholder="일반"
                  onChange={(e) => setForm((f) => ({ ...f, category: e.target.value }))}
                />
              </label>
              <datalist id="todo-categories">
                {categories.map((c) => (
                  <option key={c} value={c} />
                ))}
              </datalist>
            </div>
            {formError && <p className="field-error">{formError}</p>}
          </form>

          <div className="filter-bar">
            <Segmented value={status} onChange={setStatus} options={STATUS_OPTIONS} label="상태" />
            <button
              type="button"
              className={`chip ${date === today ? 'is-on' : ''}`}
              aria-pressed={date === today}
              onClick={() => setDate((d) => (d === today ? null : today))}
            >
              오늘 할 일
            </button>
            <select value={category} onChange={(e) => setCategory(e.target.value)} aria-label="카테고리 필터">
              <option value="">모든 카테고리</option>
              {categories.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
            <div className="search search-small">
              <Icon name="search" size={12} />
              <input
                ref={searchRef}
                type="search"
                value={queryInput}
                onChange={(e) => setQueryInput(e.target.value)}
                placeholder="할 일 찾기"
                aria-label="할 일 검색"
              />
            </div>
          </div>
          {date && (
            <p className="date-chip">
              <Icon name="calendar" size={12} /> {fmtDate(date)} 마감인 할 일
              <button type="button" onClick={() => setDate(null)} aria-label="날짜 필터 해제">
                ×
              </button>
            </p>
          )}

          {list && list.length === 0 ? (
            filtersActive ? (
              <EmptyState character="momo" title="이 조건에 맞는 할 일이 없어요.">
                다른 날짜나 상태를 골라 보세요.
              </EmptyState>
            ) : (
              <EmptyState character="disk" title="할 일 목록이 비어 있어요.">
                위 입력창에 첫 할 일을 적어 보세요.
              </EmptyState>
            )
          ) : (
            <ul className="todo-list">
              {(list || []).map((t) => {
                const a = anim[t.id];
                const done = a ? a === 'done' : t.isCompleted;
                const overdue = !t.isCompleted && t.dueDate && t.dueDate < today;
                return (
                  <li key={t.id} className={`todo-card prio-${t.priority.toLowerCase()} ${done ? 'is-done' : ''} ${a ? `anim-${a}` : ''}`}>
                    <button
                      type="button"
                      className="todo-check"
                      role="checkbox"
                      aria-checked={done}
                      aria-label={`${t.title} ${done ? '완료 취소' : '완료로 표시'}`}
                      onClick={() => toggle(t)}
                    >
                      <Icon name="check" size={14} />
                    </button>
                    <div className="todo-body">
                      <p className="todo-title">{t.title}</p>
                      {t.description && <p className="todo-desc">{t.description}</p>}
                      <p className="todo-meta">
                        <span className={`prio-stamp prio-${t.priority.toLowerCase()}`}>{t.priority}</span>
                        <span className="todo-cat">{t.category}</span>
                        {t.dueDate && (
                          <span className={`todo-due ${overdue ? 'is-overdue' : ''}`}>
                            {fmtDate(t.dueDate)} · {dueLabel(t.dueDate, today)}
                          </span>
                        )}
                      </p>
                    </div>
                    <span className="done-stamp" aria-hidden="true">
                      DONE
                    </span>
                    <div className="todo-actions">
                      <button type="button" className="icon-btn" onClick={() => setEditing(t)} aria-label={`${t.title} 고치기`}>
                        <Icon name="edit" size={12} />
                      </button>
                      <button type="button" className="icon-btn" onClick={() => remove(t)} aria-label={`${t.title} 삭제`}>
                        <Icon name="trash" size={12} />
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <aside className="todo-side">
          <div className="win">
            <h2 className="win-bar">날짜별 할 일</h2>
            <div className="win-body">
              <Calendar
                month={month}
                onMonthChange={setMonth}
                selected={date}
                onSelect={setDate}
                label="할 일 달력"
                renderMarker={(ymd) =>
                  marks[ymd] ? (
                    <span className={`cal-count ${marks[ymd].done === marks[ymd].total ? 'is-done' : ''}`}>
                      {marks[ymd].done}/{marks[ymd].total}
                    </span>
                  ) : null
                }
              />
              <p className="cal-legend">날짜를 누르면 그날 마감인 할 일만 보여요. 한 번 더 누르면 해제돼요.</p>
            </div>
          </div>
        </aside>
      </div>

      {editing && (
        <TodoEditModal
          todo={editing}
          categories={categories}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            notify('할 일을 저장했습니다.');
            reload();
          }}
        />
      )}
    </div>
  );
}
