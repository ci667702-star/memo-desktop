import { useCallback, useEffect, useRef, useState } from 'react';
import { useApp, useShortcut } from '../AppContext';
import { useFeedback } from '../components/Feedback';
import { Icon } from '../components/Pixel';
import { EmptyState, PageHead } from '../components/Bits';
import { PasswordModal, VaultSetupModal } from '../components/PasswordModals';
import { api } from '../services/api';
import { useLatestCallback, useLatestOnly } from '../hooks/useLatestCallback';
import { useUnsavedGuard } from '../hooks/useUnsavedGuard';
import { fmtStamp } from '../lib/date';

const blank = (category = '') => ({ title: '', content: '', category, isFavorite: false });
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

function fromDetail(d) {
  const data = { title: d.title, content: d.content, category: d.category, isFavorite: d.isFavorite };
  return { mode: 'edit', id: d.id, isLocked: d.isLocked, createdAt: d.createdAt, updatedAt: d.updatedAt, data, original: data };
}

export default function Memo({ params }) {
  const { vault, refreshVault } = useApp();
  const { notify, notifyError, confirm } = useFeedback();
  const [queryInput, setQueryInput] = useState('');
  const [filters, setFilters] = useState({ query: '', category: '', favoritesOnly: false });
  const [list, setList] = useState(null);
  const [categories, setCategories] = useState([]);
  const [editor, setEditor] = useState(null);
  const [modal, setModal] = useState(null);
  const [saving, setSaving] = useState(false);
  const searchRef = useRef(null);
  const titleRef = useRef(null);

  const isLatest = useLatestOnly();
  const load = useCallback(async () => {
    const current = isLatest();
    const [items, cats] = await Promise.all([api.memo.list(filters), api.memo.categories()]);
    if (!current()) return;
    setList(items);
    setCategories(cats);
  }, [filters, isLatest]);
  // For modal/toast callbacks: always reload with the filters on screen now.
  const reload = useLatestCallback(() => load().catch(notifyError));

  useEffect(() => {
    load().catch(notifyError);
  }, [load, notifyError]);

  useEffect(() => {
    const t = setTimeout(() => setFilters((f) => (f.query === queryInput.trim() ? f : { ...f, query: queryInput.trim() })), 200);
    return () => clearTimeout(t);
  }, [queryInput]);

  const dirty = Boolean(editor && !same(editor.data, editor.original));
  const dirtyRef = useRef(false);
  dirtyRef.current = dirty;
  useUnsavedGuard(dirty);

  const guardDiscard = useCallback(
    async () =>
      !dirtyRef.current ||
      confirm({
        title: '저장하지 않은 변경',
        message: '저장하지 않은 내용이 있습니다. 저장하지 않고 넘어갈까요?',
        confirmLabel: '저장하지 않고 이동',
        danger: true,
      }),
    [confirm]
  );

  const ensureVault = (then) => {
    if (vault?.initialized) then();
    else
      setModal({
        type: 'setup',
        then: async () => {
          await refreshVault();
          notify('비밀번호를 만들었습니다.');
          then();
        },
      });
  };

  const openDetail = (d) => {
    setEditor(fromDetail(d));
    setTimeout(() => titleRef.current?.focus(), 0);
  };

  const askUnlock = (id) =>
    setModal({
      type: 'password',
      title: '잠긴 메모 열기',
      description: '이 메모는 잠겨 있습니다. 비밀번호를 입력하면 이번 세션 동안 열립니다.',
      confirmLabel: '열기',
      onSubmit: async (pw) => {
        const d = await api.memo.unlock(id, pw);
        setModal(null);
        openDetail(d);
        refreshVault();
        reload();
      },
    });

  const openMemo = async (item) => {
    if (editor && editor.id === item.id) return;
    if (!(await guardDiscard())) return;
    if (item.isLocked && !item.sessionOpen) return askUnlock(item.id);
    try {
      openDetail(await api.memo.get(item.id));
    } catch (err) {
      if (err.code === 'LOCKED') askUnlock(item.id);
      else notifyError(err);
    }
  };

  const startNew = async () => {
    if (!(await guardDiscard())) return;
    const data = blank(filters.category);
    setEditor({ mode: 'new', data, original: data, lockOnSave: false });
    setTimeout(() => titleRef.current?.focus(), 0);
  };

  // Deep links from HOME / ARCHIVE
  const handledParams = useRef(false);
  useEffect(() => {
    if (handledParams.current || !list) return;
    handledParams.current = true;
    if (params.compose) startNew();
    else if (params.openId) {
      const item = list.find((m) => m.id === params.openId);
      if (item) openMemo(item);
      else notify({ type: 'error', message: '메모를 찾을 수 없습니다. 삭제되었을 수 있습니다.' });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [list]);

  const editorRef = useRef(editor);
  editorRef.current = editor;
  useEffect(() => {
    const onLocked = () => {
      const e = editorRef.current;
      if (e && e.isLocked) {
        if (!same(e.data, e.original)) {
          notify({ type: 'error', message: '비밀 메모가 잠기면서 저장하지 않은 변경 내용이 사라졌습니다.' });
        }
        setEditor(null);
      }
      setModal(null);
      reload();
    };
    window.addEventListener('retro:vault-locked', onLocked);
    return () => window.removeEventListener('retro:vault-locked', onLocked);
  }, [notify, reload]);

  const setField = (key, value) => setEditor((e) => ({ ...e, data: { ...e.data, [key]: value } }));

  const afterLockedChange = () => {
    refreshVault();
    reload();
  };

  const save = async () => {
    if (!editor || saving) return;
    const data = editor.data;
    if (data.title.length > 200) return notify({ type: 'error', message: '제목은 200자 이하로 입력해 주세요.' });
    if (editor.mode === 'new' && editor.lockOnSave) {
      return ensureVault(() =>
        setModal({
          type: 'password',
          title: '비밀 메모로 저장',
          description: '비밀번호를 확인한 뒤 메모를 암호화해서 저장합니다. 저장 후에는 잠긴 상태가 됩니다.',
          confirmLabel: '잠그고 저장',
          onSubmit: async (pw) => {
            await api.memo.create({ ...data, locked: true, password: pw });
            setModal(null);
            setEditor(null);
            notify('비밀 메모를 암호화해서 저장했습니다.');
            reload();
          },
        })
      );
    }
    setSaving(true);
    try {
      const d = editor.mode === 'new' ? await api.memo.create(data) : await api.memo.update(editor.id, data);
      setEditor(fromDetail(d));
      notify('메모를 저장했습니다.');
      reload();
    } catch (err) {
      if (err.code === 'LOCKED') {
        setEditor(null);
        refreshVault();
      }
      notifyError(err);
    } finally {
      setSaving(false);
    }
  };

  const lockExisting = () => {
    if (dirty) return notify({ type: 'error', message: '먼저 변경 내용을 저장해 주세요. 저장한 메모만 잠글 수 있습니다.' });
    ensureVault(() =>
      setModal({
        type: 'password',
        title: '이 메모 잠그기',
        description: '잠근 메모는 암호화되어 저장되고, 목록과 검색에서 제목과 내용이 숨겨집니다.',
        confirmLabel: '잠그기',
        onSubmit: async (pw) => {
          await api.memo.lock(editor.id, pw);
          setModal(null);
          setEditor(null);
          notify('메모를 잠갔습니다. 이제 비밀번호로만 열 수 있습니다.');
          afterLockedChange();
        },
      })
    );
  };

  const relock = async () => {
    if (!(await guardDiscard())) return;
    try {
      await api.memo.relock(editor.id);
      setEditor(null);
      notify({ type: 'info', message: '메모를 다시 잠갔습니다.' });
      afterLockedChange();
    } catch (err) {
      notifyError(err);
    }
  };

  const removeLock = async () => {
    if (dirty) return notify({ type: 'error', message: '먼저 변경 내용을 저장해 주세요.' });
    const ok = await confirm({
      title: '잠금 완전히 해제',
      message: '이 메모의 암호화를 풀고 일반 메모로 저장합니다. 목록과 검색에 제목과 내용이 보이게 됩니다.',
      confirmLabel: '계속',
    });
    if (!ok) return;
    setModal({
      type: 'password',
      title: '잠금 해제',
      description: '비밀번호를 확인하면 잠금을 해제합니다.',
      confirmLabel: '잠금 해제',
      onSubmit: async (pw) => {
        const d = await api.memo.removeLock(editor.id, pw);
        setModal(null);
        openDetail(d);
        notify('잠금을 해제했습니다. 이제 일반 메모입니다.');
        afterLockedChange();
      },
    });
  };

  const remove = async () => {
    const ok = await confirm({
      title: '메모 삭제',
      message: '이 메모를 휴지통으로 옮길까요? 휴지통에서 일정 기간 동안 되살릴 수 있습니다.',
      confirmLabel: '휴지통으로',
      danger: true,
    });
    if (!ok) return;
    const id = editor.id;
    try {
      await api.memo.remove(id);
      setEditor(null);
      afterLockedChange();
      notify({
        message: '메모를 휴지통으로 옮겼습니다.',
        action: {
          label: '되돌리기',
          onClick: () =>
            api.trash
              .restore('memo', id)
              .then(() => reload())
              .then(() => notify('메모를 되살렸습니다.'))
              .catch(notifyError),
        },
      });
    } catch (err) {
      notifyError(err);
    }
  };

  const toggleFavorite = async (item) => {
    try {
      const updated = await api.memo.setFavorite(item.id, !item.isFavorite);
      if (editor && editor.id === item.id) {
        setEditor((e) => ({
          ...e,
          data: { ...e.data, isFavorite: updated.isFavorite },
          original: { ...e.original, isFavorite: updated.isFavorite },
        }));
      }
      reload();
    } catch (err) {
      notifyError(err);
    }
  };

  const closeEditor = async () => {
    if (!(await guardDiscard())) return;
    setEditor(null);
  };

  useShortcut('leave', guardDiscard);
  useShortcut('new', startNew);
  useShortcut('save', save);
  useShortcut('find', () => searchRef.current?.focus());

  const filtered = list || [];
  const redactWidth = (id, k) => `${40 + ((id * (k + 3) * 37) % 50)}%`;

  return (
    <div className="memo-page">
      <PageHead word="Memo" title="메모 보관함">
        <button type="button" className="btn btn-primary" onClick={startNew} title="Ctrl+N">
          <Icon name="plus" /> 새 메모
        </button>
      </PageHead>

      <div className="memo-columns">
        <section className="memo-list-col" aria-label="메모 목록">
          <div className="search">
            <Icon name="search" />
            <input
              ref={searchRef}
              type="search"
              value={queryInput}
              onChange={(e) => setQueryInput(e.target.value)}
              placeholder="제목이나 내용으로 찾기"
              aria-label="메모 검색"
            />
          </div>
          <div className="chip-row" role="group" aria-label="카테고리">
            <button type="button" className={`chip ${!filters.category ? 'is-on' : ''}`} onClick={() => setFilters((f) => ({ ...f, category: '' }))}>
              전체
            </button>
            {categories.map((c) => (
              <button
                key={c}
                type="button"
                className={`chip ${filters.category === c ? 'is-on' : ''}`}
                onClick={() => setFilters((f) => ({ ...f, category: f.category === c ? '' : c }))}
              >
                {c}
              </button>
            ))}
            <button
              type="button"
              className={`chip chip-star ${filters.favoritesOnly ? 'is-on' : ''}`}
              aria-pressed={filters.favoritesOnly}
              onClick={() => setFilters((f) => ({ ...f, favoritesOnly: !f.favoritesOnly }))}
            >
              <Icon name="star" size={10} /> 즐겨찾기
            </button>
          </div>
          {filters.query && <p className="list-note">잠긴 메모는 내용이 암호화되어 있어 검색되지 않습니다.</p>}

          {list && filtered.length === 0 ? (
            filters.query || filters.category || filters.favoritesOnly ? (
              <EmptyState character="boo" title="조건에 맞는 메모가 없어요.">
                검색어나 필터를 바꿔 보세요.
              </EmptyState>
            ) : (
              <EmptyState
                character="byte"
                title="첫 메모를 남겨 보세요."
                action={
                  <button type="button" className="btn btn-primary" onClick={startNew}>
                    첫 메모 쓰기
                  </button>
                }
              />
            )
          ) : (
            <ul className="memo-list">
              {filtered.map((item) => (
                <li key={item.id}>
                  <div className={`memo-card ${item.isLocked ? 'is-locked' : ''} ${editor?.id === item.id ? 'is-active' : ''}`}>
                    <button type="button" className="memo-card-main" onClick={() => openMemo(item)}>
                      <span className="memo-card-cat">{item.category}</span>
                      {item.isLocked ? (
                        <>
                          <span className="redacted" aria-hidden="true">
                            <i style={{ width: redactWidth(item.id, 1) }} />
                            <i style={{ width: redactWidth(item.id, 2) }} />
                          </span>
                          <span className="memo-card-locked">
                            <Icon name={item.sessionOpen ? 'unlock' : 'lock'} size={12} />
                            {item.sessionOpen ? '열려 있는 비밀 메모' : '잠긴 메모 · 비밀번호 필요'}
                          </span>
                        </>
                      ) : (
                        <>
                          <span className="memo-card-title">{item.title}</span>
                          <span className="memo-card-preview">{item.preview || '내용 없음'}</span>
                        </>
                      )}
                      <span className="memo-card-date">{fmtStamp(item.updatedAt)}</span>
                    </button>
                    <button
                      type="button"
                      className={`fav-btn ${item.isFavorite ? 'is-on' : ''}`}
                      aria-pressed={item.isFavorite}
                      aria-label={item.isFavorite ? '즐겨찾기 해제' : '즐겨찾기'}
                      onClick={() => toggleFavorite(item)}
                    >
                      <Icon name="star" size={12} />
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="memo-editor-col" aria-label="메모 편집">
          {!editor ? (
            <div className="sheet sheet-empty">
              <EmptyState character="floppy" title="왼쪽에서 메모를 고르거나 새로 써 보세요.">
                Ctrl+N 으로 바로 새 메모를 시작할 수 있어요.
              </EmptyState>
            </div>
          ) : (
            <div className={`sheet ${editor.isLocked ? 'sheet-secret' : ''}`}>
              <div className="sheet-bar">
                <span className="sheet-badge">
                  {editor.mode === 'new' ? (
                    '새 메모'
                  ) : editor.isLocked ? (
                    <>
                      <Icon name="unlock" size={12} /> 비밀 메모 · 열림
                    </>
                  ) : (
                    '일반 메모'
                  )}
                </span>
                <div className="sheet-tools">
                  <button type="button" className="btn btn-primary btn-small" onClick={save} disabled={saving} title="Ctrl+S">
                    {saving ? '저장 중…' : '저장'}
                  </button>
                  {editor.mode === 'edit' && (
                    <>
                      <button
                        type="button"
                        className={`btn btn-small ${editor.data.isFavorite ? 'is-on' : ''}`}
                        aria-pressed={editor.data.isFavorite}
                        onClick={() => toggleFavorite({ id: editor.id, isFavorite: editor.data.isFavorite })}
                      >
                        <Icon name="star" size={11} /> {editor.data.isFavorite ? '즐겨찾기됨' : '즐겨찾기'}
                      </button>
                      {editor.isLocked ? (
                        <>
                          <button type="button" className="btn btn-small" onClick={relock}>
                            <Icon name="lock" size={11} /> 다시 잠그기
                          </button>
                          <button type="button" className="btn btn-small" onClick={removeLock}>
                            잠금 해제
                          </button>
                        </>
                      ) : (
                        <button type="button" className="btn btn-small" onClick={lockExisting}>
                          <Icon name="lock" size={11} /> 잠그기
                        </button>
                      )}
                      <button type="button" className="btn btn-small btn-danger-ghost" onClick={remove}>
                        <Icon name="trash" size={11} /> 삭제
                      </button>
                    </>
                  )}
                  <button type="button" className="btn btn-small btn-ghost" onClick={closeEditor}>
                    닫기
                  </button>
                </div>
              </div>

              <input
                ref={titleRef}
                className="sheet-title"
                value={editor.data.title}
                maxLength={200}
                placeholder="제목 (비워 두면 ‘제목 없음’)"
                onChange={(e) => setField('title', e.target.value)}
                aria-label="제목"
              />
              <div className="sheet-meta">
                <label className="inline-field">
                  카테고리
                  <input
                    list="memo-categories"
                    value={editor.data.category}
                    maxLength={30}
                    placeholder="일반"
                    onChange={(e) => setField('category', e.target.value)}
                  />
                </label>
                <datalist id="memo-categories">
                  {categories.map((c) => (
                    <option key={c} value={c} />
                  ))}
                </datalist>
                {editor.mode === 'new' ? (
                  <label className="check">
                    <input
                      type="checkbox"
                      checked={editor.lockOnSave}
                      onChange={(e) => setEditor((x) => ({ ...x, lockOnSave: e.target.checked }))}
                    />
                    <span>잠금 메모로 저장</span>
                  </label>
                ) : (
                  <span className="sheet-dates">
                    만든 날 {fmtStamp(editor.createdAt)} / 고친 날 {fmtStamp(editor.updatedAt)}
                  </span>
                )}
              </div>
              <textarea
                className="sheet-body"
                value={editor.data.content}
                placeholder="여기에 적어 보세요."
                onChange={(e) => setField('content', e.target.value)}
                aria-label="내용"
              />
              <div className="sheet-foot">
                <span className={dirty ? 'is-dirty' : ''}>{dirty ? '저장하지 않은 변경이 있어요' : editor.mode === 'new' ? '아직 저장 전' : '저장됨'}</span>
                <span>{editor.data.content.length.toLocaleString('ko-KR')}자</span>
              </div>
            </div>
          )}
        </section>
      </div>

      {modal?.type === 'password' && <PasswordModal {...modal} onClose={() => setModal(null)} />}
      {modal?.type === 'setup' && (
        <VaultSetupModal
          onClose={() => setModal(null)}
          onDone={() => {
            const then = modal.then;
            setModal(null);
            then();
          }}
        />
      )}
    </div>
  );
}
