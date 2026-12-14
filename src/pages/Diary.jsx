import { useCallback, useEffect, useRef, useState } from 'react';
import { useShortcut } from '../AppContext';
import { useFeedback } from '../components/Feedback';
import { Card, SearchInput } from '../components/Card';
import { Calendar } from '../components/Calendar';
import { Modal } from '../components/Modal';
import { TagInput } from '../components/Bits';
import { Icon, MoodIcon, MOODS, MOOD_LABELS, MOOD_COLORS } from '../components/Icon';
import { useAutosave, SAVE_LABEL } from '../hooks/useAutosave';
import { useUnsavedGuard } from '../hooks/useUnsavedGuard';
import { useLatestCallback, useLatestOnly } from '../hooks/useLatestCallback';
import { api } from '../services/api';
import { fmtDate, parseYmd, thisMonth, todayYmd, WEEK } from '../lib/date';

let sessionSeq = 0;
const blank = (entryDate) => ({ title: '', content: '', mood: 'NORMAL', tags: [], entryDate });

function MoodPicker({ value, onChange }) {
  return (
    <div className="mood-picker" role="radiogroup" aria-label="기분">
      {MOODS.map((m) => (
        <button key={m} type="button" role="radio" aria-checked={value === m} className={`mood-opt ${value === m ? 'is-on' : ''}`} onClick={() => onChange(m)} title={MOOD_LABELS[m]}>
          <MoodIcon mood={m} size={22} withTitle={false} />
          <span>{MOOD_LABELS[m]}</span>
        </button>
      ))}
    </div>
  );
}

function ExportModal({ request, onClose }) {
  const { notify, notifyError } = useFeedback();
  const [scope, setScope] = useState(request.single ? 'single' : request.ids.length ? 'selected' : 'all');
  const [busy, setBusy] = useState(null);

  const run = async (format) => {
    setBusy(format);
    try {
      const res = await api.diary.export({ scope, ids: scope === 'all' ? undefined : request.ids, format });
      if (res.canceled) return setBusy(null);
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

  return (
    <Modal title="일기 내보내기" onClose={onClose} busy={Boolean(busy)}>
      <div className="form">
        <div className="pill-group" role="radiogroup" aria-label="내보낼 일기">
          <button type="button" role="radio" aria-checked={scope === 'all'} className={`pill pill-sm ${scope === 'all' ? 'is-on' : ''}`} onClick={() => setScope('all')}>
            모든 일기
          </button>
          <button
            type="button"
            role="radio"
            aria-checked={scope !== 'all'}
            disabled={!request.ids.length}
            className={`pill pill-sm ${scope !== 'all' ? 'is-on' : ''}`}
            onClick={() => setScope(request.single ? 'single' : 'selected')}
          >
            {request.single ? '이 일기' : `고른 일기 ${request.ids.length}편`}
          </button>
        </div>
        <p className="muted" style={{ margin: 0 }}>
          다음 화면에서 저장할 위치와 파일 이름을 고를 수 있어요.
        </p>
        <div className="export-choices">
          <button type="button" className="pill export-choice" onClick={() => run('txt')} disabled={Boolean(busy)}>
            <b>TXT</b>
            <span>{busy === 'txt' ? '내보내는 중…' : '메모장에서 바로 열리는 글 파일'}</span>
          </button>
          <button type="button" className="pill export-choice" onClick={() => run('pdf')} disabled={Boolean(busy)}>
            <b>PDF</b>
            <span>{busy === 'pdf' ? 'PDF 만드는 중…' : '인쇄하기 좋은 문서'}</span>
          </button>
        </div>
      </div>
    </Modal>
  );
}

export default function Diary({ params }) {
  const { notify, notifyError } = useFeedback();
  const [query, setQuery] = useState('');
  const [debounced, setDebounced] = useState('');
  const [mood, setMood] = useState(null);
  const [tag, setTag] = useState(null);
  const [date, setDate] = useState(params.date || null);
  const [month, setMonth] = useState((params.date || todayYmd()).slice(0, 7));
  const [items, setItems] = useState(null);
  const [marks, setMarks] = useState({});
  const [tags, setTags] = useState([]);
  const [editor, setEditor] = useState(null);
  const [picking, setPicking] = useState(false);
  const [sideOpen, setSideOpen] = useState(false); // narrow window only: calendar and filters folded away
  const [picked, setPicked] = useState([]);
  const [exporting, setExporting] = useState(null);
  const ids = useRef(new Map());
  const searchRef = useRef(null);
  const contentRef = useRef(null);
  const isLatest = useLatestOnly();

  useEffect(() => {
    const t = setTimeout(() => setDebounced(query.trim()), 200);
    return () => clearTimeout(t);
  }, [query]);

  const load = useCallback(async () => {
    const latest = isLatest();
    const f = { query: debounced };
    if (date) f.date = date;
    if (mood) f.mood = mood;
    if (tag) f.tag = tag;
    const [list, cal, tagList] = await Promise.all([api.diary.list(f), api.diary.calendar(month), api.diary.tags()]);
    if (!latest()) return;
    setItems(list);
    setMarks(Object.fromEntries(cal.map((c) => [c.date, c])));
    setTags(tagList);
  }, [debounced, date, mood, tag, month, isLatest]);
  useEffect(() => {
    load().catch(notifyError);
  }, [load, notifyError]);
  const reload = useLatestCallback(() => load().catch(notifyError));

  const save = useCallback(
    async (session, data) => {
      const id = ids.current.get(session);
      if (id) {
        await api.diary.update(id, data);
      } else {
        if (!data.title.trim() && !data.content.trim()) return;
        const created = await api.diary.create(data);
        ids.current.set(session, created.id);
        setEditor((e) => (e && e.session === session ? { ...e, id: created.id } : e));
      }
      reload();
    },
    [reload]
  );

  const autosave = useAutosave({
    docKey: editor ? editor.session : 'none',
    value: editor ? editor.data : null,
    enabled: Boolean(editor),
    save: (data) => save(editor.session, data),
    onError: notifyError,
  });
  useUnsavedGuard(autosave.status === 'dirty' || autosave.status === 'saving' || autosave.status === 'error');

  const startEditor = (entry) => {
    const session = ++sessionSeq;
    if (entry.id) ids.current.set(session, entry.id);
    setEditor({
      session,
      id: entry.id || null,
      data: { title: entry.title || '', content: entry.content || '', mood: entry.mood || 'NORMAL', tags: entry.tags || [], entryDate: entry.entryDate },
    });
  };

  const compose = useLatestCallback(async () => {
    await autosave.flush();
    startEditor(blank(date || todayYmd()));
    setTimeout(() => contentRef.current?.focus(), 0);
  });

  const open = useLatestCallback(async (id) => {
    await autosave.flush();
    try {
      startEditor(await api.diary.get(id));
    } catch (err) {
      notifyError(err);
    }
  });

  useEffect(() => {
    if (params.compose) compose();
    else if (params.openId) open(params.openId);
    // once per navigation
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params._k]);

  useShortcut('new', compose);
  useShortcut('find', () => searchRef.current?.focus());
  useShortcut('save', () => autosave.flush());

  const setField = (key, value) => setEditor((e) => ({ ...e, data: { ...e.data, [key]: value } }));

  const remove = async () => {
    await autosave.flush();
    const id = ids.current.get(editor.session);
    setEditor(null);
    if (!id) return;
    try {
      await api.diary.remove(id);
      reload();
      notify({
        message: '일기를 휴지통으로 옮겼습니다.',
        action: { label: '되돌리기', onClick: () => api.trash.restore('diary', id).then(() => reload()).catch(notifyError) },
      });
    } catch (err) {
      notifyError(err);
    }
  };

  const togglePick = (id) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));
  const activeId = editor ? editor.id : null;
  // Narrow window: one pane at a time. Leaving the entry saves first, then shows the list.
  const backToList = useLatestCallback(async () => {
    await autosave.flush();
    setEditor(null);
  });

  return (
    <div className="diary-page">
      <div className="page-tools">
        <button type="button" className="pill pill-primary" onClick={compose}>
          <Icon name="plus" size={14} /> 새 일기
        </button>
        <span className="topbar-spacer" />
        <button
          type="button"
          className={`pill pill-sm ${picking ? 'is-on' : ''}`}
          onClick={() => {
            setPicking((p) => !p);
            setPicked([]);
          }}
          aria-pressed={picking}
        >
          {picking ? `고르는 중 · ${picked.length}편` : '골라서 내보내기'}
        </button>
        <button type="button" className="pill pill-sm" onClick={() => setExporting({ ids: picking ? picked : [] })}>
          <Icon name="export" size={14} /> 내보내기
        </button>
      </div>

      <div className={`diary-cols pane-split ${editor ? 'has-open' : ''}`}>
        <Card
          title="일기장"
          className="diary-list-card"
          left={
            <button
              type="button"
              className={`icon-btn narrow-only ${date || mood || tag ? 'has-filter' : ''}`}
              onClick={() => setSideOpen((o) => !o)}
              aria-pressed={sideOpen}
              aria-label="달력과 필터"
              title="달력과 필터"
            >
              <Icon name="calendar" />
            </button>
          }
          right={<SearchInput value={query} onChange={setQuery} inputRef={searchRef} placeholder="찾기…" label="일기 찾기" />}
        >
          <div className={`diary-side ${sideOpen ? 'is-open' : ''}`}>
            <Calendar
              month={month}
              onMonthChange={setMonth}
              selected={date}
              onSelect={setDate}
              renderMarker={(ymd) => marks[ymd] && <i className="mini-dot" style={{ background: MOOD_COLORS[marks[ymd].mood] || 'var(--yellow)' }} />}
            />
            <div className="chips" aria-label="기분으로 거르기">
              {MOODS.map((m) => (
                <button key={m} type="button" className={`chip chip-mood ${mood === m ? 'is-on' : ''}`} aria-pressed={mood === m} onClick={() => setMood(mood === m ? null : m)} title={MOOD_LABELS[m]}>
                  <MoodIcon mood={m} size={14} withTitle={false} /> {MOOD_LABELS[m]}
                </button>
              ))}
            </div>
            {tags.length > 0 && (
              <div className="chips" aria-label="태그로 거르기">
                {tags.slice(0, 12).map((t) => (
                  <button key={t.tag} type="button" className={`chip ${tag === t.tag ? 'is-on' : ''}`} aria-pressed={tag === t.tag} onClick={() => setTag(tag === t.tag ? null : t.tag)}>
                    #{t.tag}
                  </button>
                ))}
              </div>
            )}
          </div>
          {items && items.length === 0 ? (
            <div className="empty">
              <p className="empty-title">{date || mood || tag || debounced ? '맞는 일기가 없어요' : '첫 일기를 써 보세요'}</p>
            </div>
          ) : (
            <ul className="rows diary-rows">
              {(items || []).map((d) => {
                const day = parseYmd(d.entryDate);
                return (
                  <li key={d.id} className={`row diary-row ${d.id === activeId ? 'is-active' : ''}`}>
                    {picking ? (
                      <input type="checkbox" className="pick" checked={picked.includes(d.id)} onChange={() => togglePick(d.id)} aria-label={`${d.title} 고르기`} />
                    ) : (
                      <MoodIcon mood={d.mood} size={19} />
                    )}
                    <button type="button" className="row-main row-button" onClick={() => (picking ? togglePick(d.id) : open(d.id))}>
                      <div className="row-title">{d.title}</div>
                      <div className="row-sub">
                        {day.getMonth() + 1}월 {day.getDate()}일 {WEEK[day.getDay()]}
                        {d.tags.length ? ` · ${d.tags.map((t) => `#${t}`).join(' ')}` : ''}
                      </div>
                    </button>
                    <span />
                  </li>
                );
              })}
            </ul>
          )}
        </Card>

        {!editor ? (
          <Card title="오늘의 일기" className="diary-sheet">
            <div className="empty sheet-empty">
              <p className="empty-title">왼쪽에서 일기를 고르거나 새로 쓰세요</p>
              <button type="button" className="pill" onClick={compose}>
                <Icon name="plus" size={14} /> 새 일기
              </button>
            </div>
          </Card>
        ) : (
          <Card
            title={editor.data.entryDate ? fmtDate(editor.data.entryDate) : '일기'}
            className="diary-sheet"
            left={
              <button type="button" className="icon-btn narrow-only" onClick={backToList} aria-label="목록으로" title="목록으로">
                <Icon name="left" />
              </button>
            }
            right={
              <>
                <button
                  type="button"
                  className="icon-btn"
                  onClick={async () => {
                    await autosave.flush();
                    const id = ids.current.get(editor.session);
                    if (id) setExporting({ ids: [id], single: true });
                  }}
                  disabled={!editor.id}
                  title="이 일기 내보내기"
                  aria-label="이 일기 내보내기"
                >
                  <Icon name="export" />
                </button>
                <button type="button" className="icon-btn danger" onClick={remove} title="삭제" aria-label="삭제">
                  <Icon name="trash" />
                </button>
              </>
            }
            footer={
              <>
                <input
                  className="input input-date"
                  type="date"
                  value={editor.data.entryDate}
                  onChange={(e) => e.target.value && setField('entryDate', e.target.value)}
                  aria-label="일기 날짜"
                />
                <span className="topbar-spacer" />
                {autosave.status === 'error' ? (
                  <button type="button" className="link-btn danger-text" onClick={autosave.retry}>
                    저장하지 못했어요 · 다시 시도
                  </button>
                ) : (
                  <span className={`save-state is-${autosave.status}`} aria-live="polite">
                    {editor.id || autosave.status !== 'saved' ? SAVE_LABEL[autosave.status] : '쓰기 시작하면 자동 저장돼요'}
                  </span>
                )}
              </>
            }
          >
            <div className="sheet">
              <input className="bare sheet-title" value={editor.data.title} maxLength={200} placeholder="제목 (비우면 날짜로)" onChange={(e) => setField('title', e.target.value)} aria-label="제목" />
              <MoodPicker value={editor.data.mood} onChange={(m) => setField('mood', m)} />
              <TagInput value={editor.data.tags} onChange={(t) => setField('tags', t)} />
              <textarea ref={contentRef} className="bare sheet-content" value={editor.data.content} placeholder="오늘 있었던 일을 적어 보세요." onChange={(e) => setField('content', e.target.value)} aria-label="본문" />
            </div>
          </Card>
        )}
      </div>

      {exporting && <ExportModal request={exporting} onClose={() => setExporting(null)} />}
    </div>
  );
}
