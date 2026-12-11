import { useEffect, useState } from 'react';
import { useApp } from '../AppContext';
import { useFeedback } from '../components/Feedback';
import { Icon, PixelArt } from '../components/Pixel';
import { Modal } from '../components/Modal';
import { Field, PageHead, Segmented } from '../components/Bits';
import { ShortcutList } from '../components/Shell';
import { RECOVERY_WARNING, validateNew } from '../components/PasswordModals';
import { CHARACTERS } from '../assets/sprites';
import { api } from '../services/api';

const THEMES = [
  { value: 'electric', label: '일렉트릭', desc: '파란 화면과 복사 용지' },
  { value: 'xerox', label: '제록스', desc: '흑백 복사물' },
  { value: 'night', label: '나이트', desc: '어두운 밤의 모니터' },
];
const ACCENTS = [
  { value: 'blue', label: '블루', color: '#1111FF' },
  { value: 'red', label: '레드', color: '#E0281B' },
  { value: 'green', label: '그린', color: '#0B8A43' },
  { value: 'mono', label: '모노', color: '#111111' },
];

function Section({ title, children }) {
  return (
    <section className="setup-section">
      <h2 className="setup-head">{title}</h2>
      <div className="setup-body">{children}</div>
    </section>
  );
}

function Row({ label, hint, children }) {
  return (
    <div className="setup-row">
      <div className="setup-label">
        <span>{label}</span>
        {hint && <small>{hint}</small>}
      </div>
      <div className="setup-control">{children}</div>
    </div>
  );
}

function PasswordPanel({ initialized, onChanged }) {
  const { notify } = useFeedback();
  const [form, setForm] = useState({ current: '', next: '', again: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const submit = async (e) => {
    e.preventDefault();
    if (initialized && !form.current) return setError('지금 쓰는 비밀번호를 입력해 주세요.');
    const problem = validateNew(form.next, form.again);
    if (problem) return setError(problem);
    setBusy(true);
    setError('');
    try {
      if (initialized) await api.vault.changePassword(form.current, form.next);
      else await api.vault.setup(form.next);
      setForm({ current: '', next: '', again: '' });
      notify(initialized ? '비밀번호를 바꿨습니다.' : '비밀번호를 만들었습니다. 이제 메모를 잠글 수 있어요.');
      onChanged();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className="password-panel" onSubmit={submit}>
      {initialized && (
        <Field label="지금 비밀번호">
          <input type="password" value={form.current} onChange={set('current')} autoComplete="current-password" />
        </Field>
      )}
      <Field label={initialized ? '새 비밀번호' : '비밀번호'} hint="4~64자">
        <input type="password" value={form.next} onChange={set('next')} autoComplete="new-password" />
      </Field>
      <Field label="한 번 더 입력" error={error}>
        <input type="password" value={form.again} onChange={set('again')} autoComplete="new-password" />
      </Field>
      <p className="warning-note">{RECOVERY_WARNING}</p>
      <button type="submit" className="btn btn-primary" disabled={busy}>
        {busy ? '처리 중…' : initialized ? '비밀번호 바꾸기' : '비밀번호 만들기'}
      </button>
    </form>
  );
}

function formatBytes(n) {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}

export default function Settings() {
  const { settings, updateSetting, vault, refreshVault, lockAll } = useApp();
  const { notify, notifyError } = useFeedback();
  const [info, setInfo] = useState(null);
  const [nickname, setNickname] = useState(settings.nickname);
  const [restore, setRestore] = useState(null);
  const [restoring, setRestoring] = useState(false);

  useEffect(() => {
    api.system.info().then(setInfo).catch(notifyError);
  }, [notifyError]);

  const change = async (key, value, message = '설정을 저장했습니다.') => {
    try {
      await updateSetting(key, value);
      notify(message);
    } catch (err) {
      notifyError(err);
    }
  };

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

  return (
    <div className="settings-page">
      <PageHead word="Settings" title="설정" />

      <div className="setup-grid">
        <Section title="화면">
          <Row label="테마">
            <div className="theme-cards" role="radiogroup" aria-label="테마">
              {THEMES.map((t) => (
                <button
                  key={t.value}
                  type="button"
                  role="radio"
                  aria-checked={settings.theme === t.value}
                  className={`theme-card theme-${t.value} ${settings.theme === t.value ? 'is-on' : ''}`}
                  onClick={() => change('theme', t.value, `${t.label} 테마로 바꿨습니다.`)}
                >
                  <span className="theme-swatch" aria-hidden="true">
                    <i />
                    <i />
                    <i />
                  </span>
                  <b>{t.label}</b>
                  <small>{t.desc}</small>
                </button>
              ))}
            </div>
          </Row>
          <Row label="포인트 색상" hint="사이드바와 강조색">
            <div className="accent-row" role="radiogroup" aria-label="포인트 색상">
              {ACCENTS.map((a) => (
                <button
                  key={a.value}
                  type="button"
                  role="radio"
                  aria-checked={settings.accent === a.value}
                  className={`accent-swatch ${settings.accent === a.value ? 'is-on' : ''}`}
                  onClick={() => change('accent', a.value, `포인트 색상을 ${a.label}(으)로 바꿨습니다.`)}
                >
                  <i style={{ background: a.color }} />
                  {a.label}
                </button>
              ))}
            </div>
          </Row>
          <Row label="글꼴 크기">
            <Segmented
              value={settings.fontSize}
              onChange={(v) => change('fontSize', v, '글꼴 크기를 바꿨습니다.')}
              label="글꼴 크기"
              options={[
                { value: 's', label: '작게' },
                { value: 'm', label: '보통' },
                { value: 'l', label: '크게' },
              ]}
            />
          </Row>
          <Row label="닉네임" hint="홈 화면 인사말에 쓰여요">
            <form
              className="inline-form"
              onSubmit={(e) => {
                e.preventDefault();
                change('nickname', nickname, '닉네임을 저장했습니다.');
              }}
            >
              <input value={nickname} maxLength={20} placeholder="예: 비밀요원" onChange={(e) => setNickname(e.target.value)} aria-label="닉네임" />
              <button type="submit" className="btn btn-small" disabled={nickname === settings.nickname}>
                저장
              </button>
            </form>
          </Row>
        </Section>

        <Section title="메모 잠금">
          <Row label="상태">
            <p className="status-line">
              <Icon name={vault?.initialized ? 'lock' : 'unlock'} />
              {vault?.initialized ? '비밀번호가 설정되어 있어요.' : '아직 비밀번호가 없어요. 메모를 잠그려면 먼저 만들어 주세요.'}
            </p>
          </Row>
          <Row label={vault?.initialized ? '비밀번호 변경' : '비밀번호 만들기'}>
            <PasswordPanel initialized={Boolean(vault?.initialized)} onChanged={refreshVault} />
          </Row>
          <Row label="자동 잠금" hint="열어 둔 비밀 메모를 다시 잠그기까지">
            <select
              value={settings.autoLockMinutes}
              onChange={(e) => change('autoLockMinutes', Number(e.target.value), '자동 잠금 시간을 바꿨습니다.')}
              aria-label="자동 잠금 시간"
            >
              <option value={1}>1분</option>
              <option value={5}>5분</option>
              <option value={10}>10분</option>
              <option value={30}>30분</option>
              <option value={0}>사용 안 함</option>
            </select>
          </Row>
          <Row label="지금 잠그기">
            <button type="button" className="btn" onClick={lockAll} disabled={!vault?.sessionOpen}>
              <Icon name="lock" /> 열린 비밀 메모 모두 잠그기
            </button>
          </Row>
        </Section>

        <Section title="데이터">
          <Row label="백업" hint="모든 메모·할 일·일기를 파일 하나로">
            <button type="button" className="btn btn-primary" onClick={backup}>
              <Icon name="export" /> 백업 파일 만들기
            </button>
          </Row>
          <Row label="복원" hint="백업 파일로 지금 데이터를 바꿔요">
            <button type="button" className="btn" onClick={pickRestore}>
              <Icon name="restore" /> 백업에서 복원
            </button>
          </Row>
          <Row label="휴지통 보관 기간">
            <Segmented
              value={settings.trashRetentionDays}
              onChange={(v) => change('trashRetentionDays', v, `휴지통 보관 기간을 ${v}일로 바꿨습니다.`)}
              label="휴지통 보관 기간"
              options={[
                { value: 7, label: '7일' },
                { value: 30, label: '30일' },
                { value: 90, label: '90일' },
              ]}
            />
          </Row>
          <Row label="저장 위치">
            <div className="path-box">
              <code>{info ? info.userDataPath : '…'}</code>
              <button type="button" className="btn btn-small" onClick={() => api.system.openDataFolder().catch(notifyError)}>
                <Icon name="folder" size={11} /> 폴더 열기
              </button>
            </div>
          </Row>
        </Section>

        <Section title="앱 정보">
          <div className="about">
            <PixelArt grid={CHARACTERS[4].grid} size={56} />
            <div>
              <p className="about-name">RETRO PERSONAL DESKTOP</p>
              <p className="about-sub">나만의 디지털 비밀 아지트 · 버전 {info?.appVersion}</p>
            </div>
          </div>
          {info && (
            <dl className="info-list">
              <div>
                <dt>데이터 파일</dt>
                <dd>
                  <code>{info.dbPath}</code>
                </dd>
              </div>
              <div>
                <dt>자동 백업 폴더</dt>
                <dd>
                  <code>{info.backupDir}</code>
                </dd>
              </div>
              <div>
                <dt>데이터 구조 버전</dt>
                <dd>v{info.schemaVersion}</dd>
              </div>
              <div>
                <dt>엔진</dt>
                <dd>
                  Electron {info.electron} / Chromium {info.chrome} / Node {info.node}
                </dd>
              </div>
            </dl>
          )}
          <h3 className="sub-head">키보드 단축키</h3>
          <ShortcutList />
        </Section>
      </div>

      {restore && (
        <Modal
          title="백업에서 복원"
          size="sm"
          onClose={() => !restoring && setRestore(null)}
          busy={restoring}
          footer={
            <>
              <button type="button" className="btn" onClick={() => setRestore(null)} disabled={restoring}>
                취소
              </button>
              <button type="button" className="btn btn-danger" onClick={doRestore} disabled={restoring}>
                {restoring ? '복원 중…' : '이 백업으로 복원'}
              </button>
            </>
          }
        >
          <p>
            <b>{restore.fileName}</b>
          </p>
          <ul className="restore-counts">
            <li>메모 {restore.counts.memos}개</li>
            <li>할 일 {restore.counts.todos}개</li>
            <li>일기 {restore.counts.diaries}편</li>
          </ul>
          <p className="warning-note">
            지금 데이터가 이 백업의 내용으로 바뀝니다. 바뀌기 전 데이터는 자동 백업 폴더에 따로 저장해 둡니다. 잠긴 메모는 백업을 만들 때의 비밀번호로 열립니다.
          </p>
        </Modal>
      )}
    </div>
  );
}
