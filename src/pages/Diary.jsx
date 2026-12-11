import { useCallback, useEffect, useRef, useState } from 'react';
import { useShortcut } from '../AppContext';
import { useFeedback } from '../components/Feedback';
import { Icon, MoodIcon, MOODS, MOOD_LABELS } from '../components/Pixel';
import { Calendar } from '../components/Calendar';
import { Modal } from '../components/Modal';
import { EmptyState, Field, PageHead, TagInput } from '../components/Bits';
import { api } from '../services/api';
import { useLatestCallback, useLatestOnly } from '../hooks/useLatestCallback';
import { useUnsavedGuard } from '../hooks/useUnsavedGuard';
import { fmtDate, fmtStamp, parseYmd, thisMonth, todayYmd, WEEK } from '../lib/date';

const blank = (entryDate) => ({ title: '', content: '', mood: 'NORMAL', tags: [], entryDate });
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

function MoodPicker({ value, onChange }) {
  return (
    <div className="mood-picker" role="radiogroup" aria-label="기분">
      {MOODS.map((m) => (
        <button key={m} type="button" role="radio" aria-checked={value === m} className={value === m ? 'is-on' : ''} onClick={() => onChange(m)}>
          <MoodIcon mood={m} size={28} withTitle={false} />
          <span>{m}</span>
          <small>{MOOD_LABELS[m]}</small>
        </button>
      ))}
    </div>
  );
}

function DiaryEditor({ initial, id, onClose, onSaved }) {
  const { confirm } = useFeedback();
  const [data, setData] = useState(initial);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k, v) => setData((d) => ({ ...d, [k]: v }));
  useUnsavedGuard(!same(data, initial));

  const save = async () => {
    if (busy) return;
    if (!data.entryDate) return setError('일기 날짜를 골라 주세요.');
    setBusy(true);
    try {
      const saved = id ? await api.diary.update(id, data) : await api.diary.create(data);
      onSaved(saved);
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };

  const cancel = async () => {
    if (!same(data, initial)) {
      const ok = await confirm({
        title: '작성 취소',
        message: '저장하지 않은 내용이 사라집니다. 닫을까요?',
        confirmLabel: '저장하지 않고 닫기',
        danger: true,
      });
      if (!ok) return;
    }
    onClose();
  };

  useShortcut('save', save);

  return (
    <Modal
      title={id ? '일기 고치기' : '새 일기'}
      size="lg"
      onClose={cancel}
      busy={busy}
      footer={
        <>
          {error && <span className="field-error foot-error">{error}</span>}
          <button type="button" className="btn" onClick={cancel} disabled={busy}>
            취소
          </button>
          <button type="button" className="btn btn-primary" onClick={save} disabled={busy} title="Ctrl+S">
            {busy ? '저장 중…' : '일기 저장'}
          </button>
        </>
      }
    >
      <div className="diary-editor">
        <div className="diary-editor-top">
          <Field label="날짜">
            <input type="date" value={data.entryDate} onChange={(e) => set('entryDate', e.target.value)} />
          </Field>
          <Field label="제목" className="grow">
            <input value={data.title} maxLength={200} placeholder={`비워 두면 ‘${(data.entryDate || '').replace(/-/g, '.')} 일기’`} onChange={(e) => set('title', e.target.value)} data-autofocus />
          </Field>
        </div>
        <div className="field">
          <span className="field-label">오늘의 기분</span>
          <MoodPicker value={data.mood} onChange={(m) => set('mood', m)} />
        </div>
        <div className="field">
          <span className="field-label">태그</span>
          <TagInput value={data.tags} onChange={(t) => set('tags', t)} />
        </div>
        <Field label="본문">
          <textarea className="diary-textarea" value={data.content} placeholder="오늘 있었던 일, 떠오른 생각을 적어 보세요." onChange={(e) => set('content', e.target.value)} />
        </Field>
      </div>
    </Modal>
  );
}

function ExportModal({ request, onClose }) {
  const { notify, notifyError } = useFeedback();
  const [busy, setBusy] = useState(null);

  const run = async (format) => {
    setBusy(format);
    try {
      const res = await api.diary.export({ ...request, format });
      if (res.canceled) {
        setBusy(null);
        return;
      }
      onClose();
      notify({
        message: `일기 ${res.count}편을 ${res.fileName} 파일로 내보냈습니다.`,
        action: { label: '폴더 열기', onClick: () => api.system.showItemInFolder(res.path).catch(notifyError) },
      });
    } catch (err) {
      setBusy(null);
      notifyError(err);
    }
  };

  const what = request.scope === 'all' ? '모든 일기' : request.scope === 'single' ? '이 일기' : `선택한 일기 ${request.ids.length}편`;
  return (
    <Modal title="일기 내보내기" size="sm" onClose={onClose} busy={Boolean(busy)}>
      <p className="export-what">{what}를 파일로 저장합니다. 다음 화면에서 저장할 위치와 파일 이름을 바꿀 수 있어요.</p>
      <div className="export-choices">
        <button type="button" className="export-choice" onClick={() => run('txt')} disabled={Boolean(busy)}>
          <b>TXT</b>
          <span>메모장에서 바로 열리는 텍스트 파일</span>
          {busy === 'txt' && <em>내보내는 중…</em>}
        </button>
        <button type="button" className="export-choice" onClick={() => run('pdf')} disabled={Boolean(busy)}>
          <b>PDF</b>
          <span>기분 아이콘과 태그가 들어간 인쇄용 문서</span>
          {busy === 'pdf' && <em>PDF 만드는 중…</em>}
        </button>
      </div>
    </Modal>
  );
}

function DiaryReader({ entry, onClose, onEdit, onDelete, onExport }) {
  return (
    <Modal
      title={fmtDate(entry.entryDate)}
      size="lg"
      onClose={onClose}
      footer={
        <>
          <button type="button" className="btn btn-danger-ghost" onClick={onDelete}>
            <Icon name="trash" size={11} /> 삭제
          </button>
          <span className="foot-spacer" />
          <button type="button" className="btn" onClick={onExport}>
            <Icon name="export" size={11} /> 내보내기
          </button>
          <button type="button" className="btn btn-primary" onClick={onEdit} data-autofocus>
            <Icon name="edit" size={11} /> 고치기
          </button>
        </>
      }
    >
      <article className="reader">
        <header className="reader-head">
          <MoodIcon mood={entry.mood} size={40} />
          <div>
            <h3 className="reader-title">{entry.title}</h3>
            <p className="reader-meta">
              {entry.mood} {MOOD_LABELS[entry.mood]} · 작성 {fmtStamp(entry.createdAt)} · 수정 {fmtStamp(entry.updatedAt)}
            </p>
            {entry.tags.length > 0 && (
              <p className="reader-tags">
                {entry.tags.map((t) => (
                  <span key={t} className="tag-chip static">
                    #{t}
                  </span>
                ))}
              </p>
            )}
          </div>
        </header>
        <div className="reader-body">{entry.content || '본문이 비어 있어요.'}</div>
      </article>
    </Modal>
  );
}

export default function Diary({ params }) {
  const { notify, notifyError, confirm } = useFeedback();
  const [queryInput, setQueryInput] = useState('');
  const [filters, setFilters] = useState({ query: '', mood: '', tag: '', date: params.date || null });
  const [list, setList] = useState(null);
  const [month, setMonth] = useState((params.date || '').slice(0, 7) || thisMonth());
  const [marks, setMarks] = useState({});
  const [tags, setTags] = useState([]);
  const [selecting, setSelecting] = useState(false);
  const [selected, setSelected] = useState(new Set());
  const [reader, setReader] = useState(null);
  const [editor, setEditor] = useState(null);
  const [exportReq, setExportReq] = useState(null);
  const searchRef = useRef(null);

  const isLatest = useLatestOnly();
  const loadList = useCallback(() => {
    const current = isLatest();
    return api.diary.list(filters).then((items) => current() && setList(items));
  }, [filters, isLatest]);
  const loadSide = useCallback(
    () =>
      Promise.all([api.diary.calendar(month), api.diary.tags()]).then(([cal, t]) => {
        setMarks(Object.fromEntries(cal.map((x) => [x.date, x])));
        setTags(t);
      }),
    [month]
  );
  const reload = useLatestCallback(() => Promise.all([loadList(), loadSide()]).catch(notifyError));

  useEffect(() => {
    loadList().catch(notifyError);
  }, [loadList, notifyError]);
  useEffect(() => {
    loadSide().catch(notifyError);
  }, [loadSide, notifyError]);
  useEffect(() => {
    const t = setTimeout(() => setFilters((f) => (f.query === queryInput.trim() ? f : { ...f, query: queryInput.trim() })), 200);
    return () => clearTimeout(t);
  }, [queryInput]);

  const openReader = useCallback((id) => api.diary.get(id).then(setReader).catch(notifyError), [notifyError]);
  const startNew = (entryDate = todayYmd()) => setEditor({ initial: blank(entryDate), id: null });

  useEffect(() => {
    if (params.compose) startNew(params.date || todayYmd());
    else if (params.openId) openReader(params.openId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useShortcut('new', () => !editor && startNew(filters.date || todayYmd()));
  useShortcut('find', () => searchRef.current?.focus());

  const remove = async (entry) => {
    const ok = await confirm({
      title: '일기 삭제',
      message: `‘${entry.title}’ 일기를 휴지통으로 옮길까요?`,
      confirmLabel: '휴지통으로',
      danger: true,
    });
    if (!ok) return;
    try {
      await api.diary.remove(entry.id);
      setReader(null);
      reload();
      notify({
        message: '일기를 휴지통으로 옮겼습니다.',
        action: {
          label: '되돌리기',
          onClick: () => api.trash.restore('diary', entry.id).then(reload).then(() => notify('일기를 되살렸습니다.')).catch(notifyError),
        },
      });
    } catch (err) {
      notifyError(err);
    }
  };

  const toggleSelect = (id) =>
    setSelected((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  const filtering = filters.query || filters.mood || filters.tag || filters.date;
  const items = list || [];

  return (
    <div className="diary-page">
      <PageHead word="Diary" title="일기장">
        <button type="button" className="btn" onClick={() => setExportReq({ scope: 'all' })} disabled={!items.length && !filtering}>
          <Icon name="export" /> 전체 내보내기
        </button>
        <button type="button" className="btn btn-primary" onClick={() => startNew(filters.date || todayYmd())} title="Ctrl+N">
          <Icon name="edit" /> 일기 쓰기
        </button>
      </PageHead>

      <div className="diary-columns">
        <aside className="diary-side">
          <div className="win">
            <h2 className="win-bar">날짜로 보기</h2>
            <div className="win-body">
              <Calendar
                month={month}
                onMonthChange={setMonth}
                selected={filters.date}
                onSelect={(d) => setFilters((f) => ({ ...f, date: d }))}
                label="일기 달력"
                renderMarker={(ymd) => (marks[ymd] ? <MoodIcon mood={marks[ymd].mood} size={14} withTitle={false} /> : null)}
              />
            </div>
          </div>
          <div className="win">
            <h2 className="win-bar">기분으로 보기</h2>
            <div className="win-body mood-filter">
              {MOODS.map((m) => (
                <button
                  key={m}
                  type="button"
                  className={filters.mood === m ? 'is-on' : ''}
                  aria-pressed={filters.mood === m}
                  onClick={() => setFilters((f) => ({ ...f, mood: f.mood === m ? '' : m }))}
                  title={`${m} ${MOOD_LABELS[m]}`}
                >
                  <MoodIcon mood={m} size={22} withTitle={false} />
                  <span>{MOOD_LABELS[m]}</span>
                </button>
              ))}
            </div>
          </div>
          {tags.length > 0 && (
            <div className="win">
              <h2 className="win-bar">태그</h2>
              <div className="win-body tag-cloud">
                {tags.map((t) => (
                  <button
                    key={t.tag}
                    type="button"
                    className={`tag-chip ${filters.tag === t.tag ? 'is-on' : ''}`}
                    aria-pressed={filters.tag === t.tag}
                    onClick={() => setFilters((f) => ({ ...f, tag: f.tag === t.tag ? '' : t.tag }))}
                  >
                    #{t.tag} <small>{t.count}</small>
                  </button>
                ))}
              </div>
            </div>
          )}
        </aside>

        <section className="diary-main">
          <div className="filter-bar">
            <div className="search">
              <Icon name="search" />
              <input
                ref={searchRef}
                type="search"
                value={queryInput}
                onChange={(e) => setQueryInput(e.target.value)}
                placeholder="제목, 본문, 태그로 찾기"
                aria-label="일기 검색"
              />
            </div>
            {!selecting ? (
              <button type="button" className="btn" onClick={() => setSelecting(true)} disabled={!items.length}>
                여러 개 골라 내보내기
              </button>
            ) : (
              <div className="select-bar">
                <span>{selected.size}편 선택</span>
                <button type="button" className="btn btn-small" onClick={() => setSelected(new Set(items.map((d) => d.id)))}>
                  보이는 일기 모두
                </button>
                <button
                  type="button"
                  className="btn btn-small btn-primary"
                  disabled={!selected.size}
                  onClick={() => setExportReq({ scope: 'selected', ids: [...selected] })}
                >
                  선택 내보내기
                </button>
                <button
                  type="button"
                  className="btn btn-small btn-ghost"
                  onClick={() => {
                    setSelecting(false);
                    setSelected(new Set());
                  }}
                >
                  그만 고르기
                </button>
              </div>
            )}
          </div>
          {filtering && (
            <p className="date-chip">
              {filters.date && <>{fmtDate(filters.date)} </>}
              {filters.mood && <>{MOOD_LABELS[filters.mood]} </>}
              {filters.tag && <>#{filters.tag} </>}
              {filters.query && <>‘{filters.query}’ </>}
              일기만 보는 중
              <button
                type="button"
                onClick={() => {
                  setQueryInput('');
                  setFilters({ query: '', mood: '', tag: '', date: null });
                }}
                aria-label="필터 모두 해제"
              >
                ×
              </button>
            </p>
          )}

          {list && items.length === 0 ? (
            filtering ? (
              <EmptyState character="boo" title="조건에 맞는 일기가 없어요." action={
                filters.date ? (
                  <button type="button" className="btn btn-primary" onClick={() => startNew(filters.date)}>
                    {fmtDate(filters.date)} 일기 쓰기
                  </button>
                ) : null
              } />
            ) : (
              <EmptyState
                character="momo"
                title="아직 쓴 일기가 없어요."
                action={
                  <button type="button" className="btn btn-primary" onClick={() => startNew()}>
                    오늘 일기 쓰기
                  </button>
                }
              >
                오늘의 기분부터 골라 보는 건 어때요?
              </EmptyState>
            )
          ) : (
            <ul className="diary-list">
              {items.map((d) => {
                const day = parseYmd(d.entryDate);
                return (
                  <li key={d.id} className={`diary-row ${selected.has(d.id) ? 'is-selected' : ''}`}>
                    {selecting && (
                      <label className="diary-select">
                        <input type="checkbox" checked={selected.has(d.id)} onChange={() => toggleSelect(d.id)} aria-label={`${d.title} 선택`} />
                      </label>
                    )}
                    <button type="button" className="diary-row-main" onClick={() => (selecting ? toggleSelect(d.id) : openReader(d.id))}>
                      <span className="diary-day">
                        <b>{day.getDate()}</b>
                        <small>
                          {day.getFullYear()}.{day.getMonth() + 1} {WEEK[day.getDay()]}
                        </small>
                      </span>
                      <MoodIcon mood={d.mood} size={26} />
                      <span className="diary-text">
                        <span className="diary-title">{d.title}</span>
                        <span className="diary-excerpt">{d.excerpt || '본문 없음'}</span>
                        {d.tags.length > 0 && <span className="diary-tags">{d.tags.map((t) => `#${t}`).join(' ')}</span>}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>

      {reader && !editor && (
        <DiaryReader
          entry={reader}
          onClose={() => setReader(null)}
          onEdit={() => {
            const { title, content, mood, tags: t, entryDate } = reader;
            setEditor({ initial: { title, content, mood, tags: t, entryDate }, id: reader.id });
          }}
          onDelete={() => remove(reader)}
          onExport={() => setExportReq({ scope: 'single', ids: [reader.id] })}
        />
      )}
      {editor && (
        <DiaryEditor
          initial={editor.initial}
          id={editor.id}
          onClose={() => setEditor(null)}
          onSaved={(saved) => {
            setEditor(null);
            setReader(saved);
            notify('일기를 저장했습니다.');
            reload();
          }}
        />
      )}
      {exportReq && (
        <ExportModal
          request={exportReq}
          onClose={() => {
            setExportReq(null);
            if (exportReq.scope === 'selected') {
              setSelecting(false);
              setSelected(new Set());
            }
          }}
        />
      )}
    </div>
  );
}
