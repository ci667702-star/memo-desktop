import { useCallback, useEffect, useRef, useState } from 'react';
import { useApp, useShortcut } from '../AppContext';
import { useFeedback } from '../components/Feedback';
import { Card, SearchInput } from '../components/Card';
import { Icon } from '../components/Icon';
import { PasswordModal, VaultSetupModal } from '../components/PasswordModals';
import { useAutosave, SAVE_LABEL } from '../hooks/useAutosave';
import { useUnsavedGuard } from '../hooks/useUnsavedGuard';
import { useLatestCallback, useLatestOnly } from '../hooks/useLatestCallback';
import { api } from '../services/api';
import { fmtStamp } from '../lib/date';

const DEFAULT_CATEGORY = '일반';
let sessionSeq = 0;

const blankData = (category) => ({ title: '', content: '', category: category || DEFAULT_CATEGORY });
const isEmpty = (d) => !d.title.trim() && !d.content.trim();

export default function Memo({ params }) {
  const { vault, refreshVault } = useApp();
  const { notify, notifyError } = useFeedback();
  const [query, setQuery] = useState('');
  const [debounced, setDebounced] = useState('');
  const [filter, setFilter] = useState({ type: 'all' });
  const [items, setItems] = useState(null);
  const [categories, setCategories] = useState([]);
  // editor: { session, id, isLocked, isFavorite, data, closed } — closed = secret memo not opened yet
  const [editor, setEditor] = useState(null);
  const [modal, setModal] = useState(null);
  const searchRef = useRef(null);
  const contentRef = useRef(null);
  const ids = useRef(new Map()); // editor session -> memo id, filled when a draft is first saved
  const isLatest = useLatestOnly();

  useEffect(() => {
    const t = setTimeout(() => setDebounced(query.trim()), 200);
    return () => clearTimeout(t);
  }, [query]);

  const load = useCallback(async () => {
    const latest = isLatest();
    const f = { query: debounced };
    if (filter.type === 'fav') f.favoritesOnly = true;
    if (filter.type === 'cat') f.category = filter.value;
    const [list, cats] = await Promise.all([api.memo.list(f), api.memo.categories()]);
    if (!latest()) return;
    setItems(list);
    setCategories(cats);
  }, [debounced, filter, isLatest]);
  useEffect(() => {
    load().catch(notifyError);
  }, [load, notifyError]);
  const reload = useLatestCallback(() => load().catch(notifyError));

  const save = useCallback(
    async (session, data) => {
      const id = ids.current.get(session);
      if (id) {
        await api.memo.update(id, data);
      } else {
        if (isEmpty(data)) return;
        const created = await api.memo.create(data);
        ids.current.set(session, created.id);
        setEditor((e) => (e && e.session === session ? { ...e, id: created.id, createdAt: created.createdAt } : e));
      }
      reload();
    },
    [reload]
  );

  const autosave = useAutosave({
    docKey: editor ? editor.session : 'none',
    value: editor && !editor.closed ? editor.data : null,
    enabled: Boolean(editor && !editor.closed),
    save: (data) => save(editor.session, data),
    onError: notifyError,
  });
  useUnsavedGuard(autosave.status === 'dirty' || autosave.status === 'saving' || autosave.status === 'error');

  const startEditor = (memo, extra = {}) => {
    const session = ++sessionSeq;
    if (memo.id) ids.current.set(session, memo.id);
    setEditor({
      session,
      id: memo.id || null,
      isLocked: Boolean(memo.isLocked),
      isFavorite: Boolean(memo.isFavorite),
      createdAt: memo.createdAt,
      closed: false,
      data: { title: memo.title || '', content: memo.content || '', category: memo.category || DEFAULT_CATEGORY },
      ...extra,
    });
  };

  const compose = useLatestCallback(async () => {
    await autosave.flush();
    startEditor({ category: filter.type === 'cat' ? filter.value : DEFAULT_CATEGORY });
    setTimeout(() => contentRef.current?.focus(), 0);
  });

  const open = useLatestCallback(async (item) => {
    await autosave.flush();
    try {
      if (item.isLocked && !item.sessionOpen) {
        startEditor({ id: item.id, isLocked: true, isFavorite: item.isFavorite, category: item.category }, { closed: true });
        return;
      }
      startEditor(await api.memo.get(item.id));
    } catch (err) {
      notifyError(err);
    }
  });

  useEffect(() => {
    if (params.compose) compose();
    else if (params.openId) api.memo.list({}).then((list) => {
      const item = list.find((m) => m.id === params.openId);
      if (item) open(item);
    }).catch(notifyError);
    // run once per navigation
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params._k]);

  useShortcut('new', compose);
  useShortcut('find', () => searchRef.current?.focus());
  useShortcut('save', () => autosave.flush());

  const setField = (key, value) => setEditor((e) => ({ ...e, data: { ...e.data, [key]: value } }));

  const openSecret = () =>
    setModal({
      kind: 'password',
      title: '비밀 메모 열기',
      confirmLabel: '열기',
      onSubmit: async (pw) => {
        const detail = await api.memo.unlock(editor.id, pw);
        setModal(null);
        startEditor(detail);
        refreshVault();
        reload();
      },
    });

  const needPassword = (then) => {
    if (vault && vault.initialized) return then();
    setModal({ kind: 'setup', then });
  };

  const lockMemo = async () => {
    await autosave.flush();
    const id = ids.current.get(editor.session);
    if (!id) return notify({ type: 'error', message: '내용을 먼저 적어 주세요. 빈 메모는 잠글 수 없습니다.' });
    needPassword(() =>
      setModal({
        kind: 'password',
        title: '비밀 메모로 잠그기',
        description: '내용을 암호화해서 저장합니다. 열 때마다 비밀번호가 필요합니다.',
        confirmLabel: '잠그기',
        onSubmit: async (pw) => {
          const item = await api.memo.lock(id, pw);
          setModal(null);
          startEditor({ ...item, title: '', content: '' }, { closed: true });
          reload();
        },
      })
    );
  };

  const relock = async () => {
    await autosave.flush();
    try {
      await api.memo.relock(editor.id);
      setEditor((e) => ({ ...e, closed: true, data: blankData(e.data.category) }));
      refreshVault();
      reload();
    } catch (err) {
      notifyError(err);
    }
  };

  const removeLock = async () => {
    await autosave.flush();
    setModal({
      kind: 'password',
      title: '잠금 풀기',
      description: '이 메모를 다시 일반 메모(암호화하지 않음)로 저장합니다.',
      confirmLabel: '잠금 풀기',
      onSubmit: async (pw) => {
        const detail = await api.memo.removeLock(editor.id, pw);
        setModal(null);
        startEditor(detail);
        refreshVault();
        reload();
      },
    });
  };

  const toggleFavorite = async () => {
    await autosave.flush();
    const id = ids.current.get(editor.session);
    if (!id) return;
    try {
      await api.memo.setFavorite(id, !editor.isFavorite);
      setEditor((e) => ({ ...e, isFavorite: !e.isFavorite }));
      reload();
    } catch (err) {
      notifyError(err);
    }
  };

  const remove = async () => {
    await autosave.flush();
    const id = ids.current.get(editor.session);
    setEditor(null);
    if (!id) return;
    try {
      await api.memo.remove(id);
      reload();
      notify({
        message: '메모를 휴지통으로 옮겼습니다.',
        action: {
          label: '되돌리기',
          onClick: () =>
            api.trash
              .restore('memo', id)
              .then(() => reload())
              .catch(notifyError),
        },
      });
    } catch (err) {
      notifyError(err);
    }
  };

  // Narrow window: one pane at a time. Leaving the sheet saves first, then shows the list.
  const backToList = useLatestCallback(async () => {
    await autosave.flush();
    setEditor(null);
  });
  const back = (
    <button type="button" className="icon-btn narrow-only" onClick={backToList} aria-label="목록으로" title="목록으로">
      <Icon name="left" />
    </button>
  );

  const activeId = editor ? editor.id : null;
  const chips = [{ type: 'all', label: '전체' }, { type: 'fav', label: '★ 즐겨찾기' }, ...categories.map((c) => ({ type: 'cat', value: c, label: c }))];

  return (
    <div className={`memo-page pane-split ${editor ? 'has-open' : ''}`}>
      <Card
        title="메모"
        className="memo-list-card"
        right={null}
        footer={
          <button type="button" className="pill" onClick={compose} style={{ width: '100%', justifyContent: 'center' }}>
            <Icon name="plus" size={14} /> 새 메모 <kbd>Ctrl+N</kbd>
          </button>
        }
      >
        <div className="list-tools">
          <SearchInput value={query} onChange={setQuery} inputRef={searchRef} placeholder="제목이나 내용으로 찾기…" label="메모 찾기" />
          <div className="chips">
            {chips.map((c) => {
              const on = filter.type === c.type && filter.value === c.value;
              return (
                <button key={`${c.type}-${c.value || ''}`} type="button" className={`chip ${on ? 'is-on' : ''}`} aria-pressed={on} onClick={() => setFilter({ type: c.type, value: c.value })}>
                  {c.label}
                </button>
              );
            })}
          </div>
        </div>
        {items && items.length === 0 ? (
          <div className="empty">
            <p className="empty-title">{debounced || filter.type !== 'all' ? '찾는 메모가 없어요' : '첫 메모를 써 보세요'}</p>
            <p>{debounced ? '잠긴 메모는 내용으로 찾을 수 없어요.' : 'Ctrl+N으로 바로 새 메모를 열 수 있어요.'}</p>
          </div>
        ) : (
          <ul className="rows memo-rows">
            {(items || []).map((m) => (
              <li key={m.id} className={`row memo-row ${m.id === activeId ? 'is-active' : ''} ${m.isLocked ? 'is-locked' : ''}`}>
                <span className="dot plain" aria-hidden="true">
                  {m.isLocked && <Icon name="lock" size={11} />}
                </span>
                <button type="button" className="row-main row-button" onClick={() => open(m)}>
                  <div className="row-title">{m.isLocked ? '잠긴 메모' : m.title}</div>
                  <div className="row-sub">
                    {m.category} · {fmtStamp(m.updatedAt)}
                  </div>
                </button>
                <span className="row-fav" aria-label={m.isFavorite ? '즐겨찾기' : undefined}>
                  {m.isFavorite && <Icon name="starOn" size={14} />}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Card>

      {!editor ? (
        <Card title="빈 종이" className="memo-sheet">
          <div className="empty sheet-empty">
            <p className="empty-title">왼쪽에서 메모를 고르거나 새로 쓰세요</p>
            <button type="button" className="pill" onClick={compose}>
              <Icon name="plus" size={14} /> 새 메모
            </button>
          </div>
        </Card>
      ) : editor.closed ? (
        <Card title="잠긴 메모" className="memo-sheet" left={back}>
          <div className="empty sheet-locked">
            <Icon name="lock" size={34} />
            <p className="empty-title">비밀 메모입니다</p>
            <p>제목과 내용은 암호화되어 있어요. 비밀번호를 넣으면 열립니다.</p>
            <button type="button" className="pill pill-primary" onClick={openSecret} data-autofocus>
              비밀번호로 열기
            </button>
          </div>
        </Card>
      ) : (
        <Card
          title={editor.isLocked ? '비밀 메모 · 열림' : editor.id ? '메모' : '새 메모'}
          className={`memo-sheet ${editor.isLocked ? 'is-secret' : ''}`}
          left={back}
          right={
            <>
              <button type="button" className={`icon-btn ${editor.isFavorite ? 'is-on' : ''}`} onClick={toggleFavorite} aria-pressed={editor.isFavorite} title="즐겨찾기" aria-label="즐겨찾기">
                <Icon name={editor.isFavorite ? 'starOn' : 'star'} />
              </button>
              {editor.isLocked ? (
                <button type="button" className="icon-btn" onClick={relock} title="다시 잠그기" aria-label="다시 잠그기">
                  <Icon name="lock" />
                </button>
              ) : (
                <button type="button" className="icon-btn" onClick={lockMemo} title="비밀 메모로 잠그기" aria-label="비밀 메모로 잠그기">
                  <Icon name="unlock" />
                </button>
              )}
              <button type="button" className="icon-btn danger" onClick={remove} title="삭제" aria-label="삭제">
                <Icon name="trash" />
              </button>
            </>
          }
          footer={
            <>
              <label className="cat-field">
                <span className="muted">카테고리</span>
                <input className="bare" value={editor.data.category} maxLength={30} onChange={(e) => setField('category', e.target.value)} aria-label="카테고리" />
              </label>
              {editor.isLocked && (
                <button type="button" className="link-btn" onClick={removeLock}>
                  잠금 풀기
                </button>
              )}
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
            <input className="bare sheet-title" value={editor.data.title} maxLength={200} placeholder="제목" onChange={(e) => setField('title', e.target.value)} aria-label="제목" />
            <textarea
              ref={contentRef}
              className="bare sheet-content"
              value={editor.data.content}
              placeholder="여기에 바로 적으세요. 자동으로 저장됩니다."
              onChange={(e) => setField('content', e.target.value)}
              aria-label="내용"
            />
          </div>
        </Card>
      )}

      {modal && modal.kind === 'password' && <PasswordModal {...modal} onClose={() => setModal(null)} />}
      {modal && modal.kind === 'setup' && (
        <VaultSetupModal
          onClose={() => setModal(null)}
          onDone={async () => {
            const { then } = modal;
            setModal(null);
            await refreshVault();
            then();
          }}
        />
      )}
    </div>
  );
}
