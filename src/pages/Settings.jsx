import { useEffect, useState } from 'react';
import { useApp } from '../AppContext';
import { useFeedback } from '../components/Feedback';
import { Card } from '../components/Card';
import { Modal } from '../components/Modal';
import { Field, Segmented } from '../components/Bits';
import { RECOVERY_WARNING, validateNew } from '../components/PasswordModals';
import { ShortcutList } from '../components/Shell';
import { Icon } from '../components/Icon';
import { api } from '../services/api';

function formatBytes(n) {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}

function Section({ title, children, note }) {
  return (
    <section className="set-section">
      <h3>{title}</h3>
      <div className="set-body">{children}</div>
      {note && <p className="set-note">{note}</p>}
    </section>
  );
}

function SettingRow({ label, children }) {
  return (
    <div className="set-row">
      <span className="set-label">{label}</span>
      <div className="set-control">{children}</div>
    </div>
  );
}

function PasswordForm({ initialized, onDone, onCancel }) {
  const { notify } = useFeedback();
  const [form, setForm] = useState({ current: '', next: '', again: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));

  const submit = async (e) => {
    e.preventDefault();
    const problem = validateNew(form.next, form.again);
    if (problem) return setError(problem);
    setBusy(true);
    setError('');
    try {
      if (initialized) await api.vault.changePassword(form.current, form.next);
      else await api.vault.setup(form.next);
      setForm({ current: '', next: '', again: '' });
      notify(initialized ? '비밀번호를 바꿨습니다.' : '비밀번호를 만들었습니다. 이제 Ctrl+L로 창을 잠글 수 있어요.');
      onDone();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className="form password-panel" onSubmit={submit}>
      {initialized && (
        <Field label="지금 비밀번호">
          <input className="input" type="password" value={form.current} onChange={(e) => set('current', e.target.value)} autoComplete="current-password" autoFocus />
        </Field>
      )}
      <Field label="새 비밀번호" hint="4~64자">
        <input className="input" type="password" value={form.next} onChange={(e) => set('next', e.target.value)} autoComplete="new-password" autoFocus={!initialized} />
      </Field>
      <Field label="한 번 더 입력" error={error}>
        <input className="input" type="password" value={form.again} onChange={(e) => set('again', e.target.value)} autoComplete="new-password" />
      </Field>
      {!initialized && <p className="note">{RECOVERY_WARNING}</p>}
      <div className="pill-group">
        <button type="button" className="pill" onClick={onCancel} disabled={busy}>
          취소
        </button>
        <button type="submit" className="pill pill-primary" disabled={busy}>
          {busy ? '저장 중…' : initialized ? '비밀번호 바꾸기' : '비밀번호 만들기'}
        </button>
      </div>
    </form>
  );
}

export default function Settings() {
  const { settings, updateSetting, vault, refreshVault, lockNow } = useApp();
  const { notify, notifyError } = useFeedback();
  const [info, setInfo] = useState(null);
  const [restore, setRestore] = useState(null);
  const [restoring, setRestoring] = useState(false);
  const [pwOpen, setPwOpen] = useState(false);

  useEffect(() => {
    api.system.info().then(setInfo).catch(notifyError);
  }, [notifyError]);

  const change = (key) => (value) => updateSetting(key, value).catch(notifyError);

  const backup = async () => {
    try {
      const res = await api.backup.create();
      if (res.canceled) return;
      notify({
        message: `백업을 만들었습니다: ${res.fileName} (${formatBytes(res.size)})`,
        action: { label: '폴더 열기', onClick: () => api.system.showItemInFolder(res.path).catch(notifyError) },
      });
    } catch (err) {
      notifyError(err);
    }
  };

  const pickRestore = async () => {
    try {
      const res = await api.backup.pickRestore();
      if (!res.canceled) setRestore(res);
    } catch (err) {
      notifyError(err);
    }
  };

  const doRestore = async () => {
    setRestoring(true);
    try {
      const res = await api.backup.restore(restore.token);
      sessionStorage.setItem(
        'retro:restored',
        `백업을 복원했습니다. 메모 ${res.counts.memos} · 할 일 ${res.counts.todos} · 일기 ${res.counts.diaries}. 이전 데이터는 ${res.safetyFileName}로 보관했어요.`
      );
      window.location.reload();
    } catch (err) {
      setRestoring(false);
      setRestore(null);
      notifyError(err);
    }
  };

  const initialized = Boolean(vault && vault.initialized);

  return (
    <div className="single-page">
      <Card title="설정" className="settings-card">
        <Section title="화면">
          <SettingRow label="밝기">
            <Segmented
              label="밝기"
              value={settings.theme}
              onChange={change('theme')}
              options={[
                { value: 'light', label: '밝게' },
                { value: 'dark', label: '어둡게' },
              ]}
            />
          </SettingRow>
          <SettingRow label="글자 크기">
            <Segmented
              label="글자 크기"
              value={settings.fontSize}
              onChange={change('fontSize')}
              options={[
                { value: 's', label: '작게' },
                { value: 'm', label: '보통' },
                { value: 'l', label: '크게' },
              ]}
            />
          </SettingRow>
        </Section>

        <Section
          title="잠금"
          note="창 잠금은 화면을 막는 잠금입니다. 일반 메모·할 일·일기는 파일에 그대로 저장되고, 파일 자체를 암호화하는 것은 비밀 메모뿐이에요."
        >
          <SettingRow label="비밀번호">
            {pwOpen ? (
              <PasswordForm
                initialized={initialized}
                onCancel={() => setPwOpen(false)}
                onDone={() => {
                  setPwOpen(false);
                  refreshVault();
                }}
              />
            ) : (
              <div className="set-inline">
                <span>{initialized ? '만들어져 있어요. 창 잠금과 비밀 메모에 같이 씁니다.' : '아직 없어요. 만들면 Ctrl+L로 창을 잠글 수 있어요.'}</span>
                <button type="button" className="pill pill-sm" onClick={() => setPwOpen(true)}>
                  {initialized ? '비밀번호 바꾸기' : '비밀번호 만들기'}
                </button>
              </div>
            )}
          </SettingRow>
          <SettingRow label="자동 잠금">
            <select className="select select-sm" value={settings.autoLockMinutes} onChange={(e) => change('autoLockMinutes')(Number(e.target.value))} aria-label="자동 잠금">
              <option value={1}>1분 동안 쓰지 않으면</option>
              <option value={5}>5분 동안 쓰지 않으면</option>
              <option value={10}>10분 동안 쓰지 않으면</option>
              <option value={30}>30분 동안 쓰지 않으면</option>
              <option value={0}>자동으로 잠그지 않음</option>
            </select>
          </SettingRow>
          <SettingRow label="다른 창으로 가면">
            <Segmented
              label="다른 창으로 가면"
              value={settings.lockOnLeave}
              onChange={change('lockOnLeave')}
              options={[
                { value: true, label: '바로 잠그기' },
                { value: false, label: '잠그지 않기' },
              ]}
            />
          </SettingRow>
          <SettingRow label="지금 잠그기">
            <button type="button" className="pill" onClick={lockNow}>
              <Icon name="lock" size={14} /> 창 잠그기 <kbd>Ctrl+L</kbd>
            </button>
          </SettingRow>
        </Section>

        <Section title="백업" note="백업 파일에는 비밀 메모가 암호화된 그대로 들어갑니다. 복원하면 백업할 때의 비밀번호로 열려요.">
          <SettingRow label="백업 파일">
            <div className="pill-group">
              <button type="button" className="pill" onClick={backup}>
                백업 만들기
              </button>
              <button type="button" className="pill" onClick={pickRestore}>
                백업에서 복원
              </button>
            </div>
          </SettingRow>
        </Section>

        <Section title="휴지통">
          <SettingRow label="보관 기간">
            <Segmented
              label="휴지통 보관 기간"
              value={settings.trashRetentionDays}
              onChange={change('trashRetentionDays')}
              options={[
                { value: 7, label: '7일' },
                { value: 30, label: '30일' },
                { value: 90, label: '90일' },
              ]}
            />
          </SettingRow>
        </Section>

        <Section title="데이터 위치">
          <SettingRow label="저장 폴더">
            <div className="path-line">
              <code>{info ? info.userDataPath : '…'}</code>
              <button type="button" className="pill pill-sm" onClick={() => api.system.openDataFolder().catch(notifyError)}>
                <Icon name="folder" size={14} /> 폴더 열기
              </button>
            </div>
          </SettingRow>
        </Section>

        <Section title="정보">
          <SettingRow label="앱">
            <span>
              내 메모장 · 버전 {info ? info.appVersion : '…'}
            </span>
          </SettingRow>
          <SettingRow label="단축키">
            <ShortcutList />
          </SettingRow>
        </Section>
      </Card>

      {restore && (
        <Modal
          title="백업에서 복원"
          onClose={() => !restoring && setRestore(null)}
          busy={restoring}
          footer={
            <>
              <button type="button" className="pill" onClick={() => setRestore(null)} disabled={restoring}>
                취소
              </button>
              <button type="button" className="pill pill-danger" onClick={doRestore} disabled={restoring}>
                {restoring ? '복원 중…' : '이 백업으로 복원'}
              </button>
            </>
          }
        >
          <div className="form">
            <b>{restore.fileName}</b>
            <span>
              메모 {restore.counts.memos}개 · 할 일 {restore.counts.todos}개 · 일기 {restore.counts.diaries}편
            </span>
            <p className="note">지금 데이터가 이 백업의 내용으로 바뀝니다. 바뀌기 전 데이터는 자동 백업 폴더에 따로 저장해 둡니다.</p>
          </div>
        </Modal>
      )}
    </div>
  );
}
