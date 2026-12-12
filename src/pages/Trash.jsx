import { useCallback, useEffect, useState } from 'react';
import { useFeedback } from '../components/Feedback';
import { Card } from '../components/Card';
import { Icon } from '../components/Icon';
import { api } from '../services/api';
import { fmtStamp } from '../lib/date';

const KIND = { memo: '메모', todo: '할 일', diary: '일기' };

export default function Trash() {
  const { notify, notifyError, confirm } = useFeedback();
  const [items, setItems] = useState(null);

  const load = useCallback(() => api.trash.list().then(setItems).catch(notifyError), [notifyError]);
  useEffect(() => {
    load();
  }, [load]);

  const restore = async (it) => {
    try {
      await api.trash.restore(it.kind, it.id);
      notify(`${KIND[it.kind]}을(를) 되살렸습니다.`);
      load();
    } catch (err) {
      notifyError(err);
    }
  };

  const purge = async (it) => {
    const ok = await confirm({
      title: '완전히 지우기',
      message: `"${it.locked ? '잠긴 메모' : it.title}"을(를) 완전히 지웁니다. 되돌릴 수 없어요.`,
      confirmLabel: '완전히 지우기',
      danger: true,
    });
    if (!ok) return;
    try {
      await api.trash.purge(it.kind, it.id);
      load();
    } catch (err) {
      notifyError(err);
    }
  };

  const empty = async () => {
    const ok = await confirm({
      title: '휴지통 비우기',
      message: `휴지통에 있는 ${items.length}개를 모두 완전히 지웁니다. 되돌릴 수 없어요.`,
      confirmLabel: '모두 지우기',
      danger: true,
    });
    if (!ok) return;
    try {
      await api.trash.empty();
      load();
    } catch (err) {
      notifyError(err);
    }
  };

  return (
    <div className="single-page">
      <Card
        title="휴지통"
        className="trash-card"
        right={
          <button type="button" className="pill pill-sm pill-danger" onClick={empty} disabled={!items || items.length === 0}>
            비우기
          </button>
        }
        footer={<span className="muted">지운 항목은 설정한 기간이 지나면 사라져요.</span>}
      >
        {items && items.length === 0 ? (
          <div className="empty">
            <p className="empty-title">휴지통이 비어 있어요</p>
          </div>
        ) : (
          <ul className="rows">
            {(items || []).map((it) => (
              <li key={`${it.kind}-${it.id}`} className="row trash-row">
                <span className="dot plain" aria-hidden="true">
                  {it.locked && <Icon name="lock" size={11} />}
                </span>
                <div className="row-main">
                  <div className="row-title">
                    {it.locked ? '잠긴 메모' : it.title}
                  </div>
                  <div className="row-sub">
                    {KIND[it.kind]} · {fmtStamp(it.deletedAt)}에 지움 · {it.daysLeft}일 남음
                  </div>
                </div>
                <div className="row-tools">
                  <button type="button" className="pill pill-sm" onClick={() => restore(it)}>
                    <Icon name="restore" size={14} /> 되살리기
                  </button>
                  <button type="button" className="icon-btn danger" onClick={() => purge(it)} aria-label="완전히 지우기" title="완전히 지우기">
                    <Icon name="trash" />
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
