'use strict';
const v = require('../../services/validate');

const DEFAULTS = Object.freeze({
  theme: 'light',
  accent: 'peach',
  fontSize: 'm',
  autoLockMinutes: 5,
  trashRetentionDays: 30,
  nickname: '',
  lockOnLeave: true,
});

// Values written by the retro version (1.0.0), read as their closest new value.
const LEGACY = {
  theme: { electric: 'light', xerox: 'light', night: 'dark' },
  accent: { blue: 'peach', red: 'peach', green: 'peach', mono: 'peach' },
};

const RULES = {
  theme: (x) => v.oneOf(x, ['light', 'dark'], { label: '테마' }),
  accent: (x) => v.oneOf(x, ['peach', 'mint', 'sky', 'lavender'], { label: '책상 색' }),
  fontSize: (x) => v.oneOf(x, ['s', 'm', 'l'], { label: '글꼴 크기' }),
  autoLockMinutes: (x) => v.oneOf(Number(x), [0, 1, 5, 10, 30], { label: '자동 잠금 시간' }),
  trashRetentionDays: (x) => v.oneOf(Number(x), [7, 30, 90], { label: '휴지통 보관 기간' }),
  nickname: (x) => v.text(x, { label: '닉네임', max: 20 }),
  lockOnLeave: (x) => v.oneOf(x, [true, false], { label: '다른 창으로 갈 때 잠금' }),
};

// Keys the main process keeps for itself; the renderer can neither read nor write them.
const INTERNAL = new Set(['windowBounds', 'lastExportDir', 'appLocked']);

function createSettings(db) {
  const getStmt = db.prepare('SELECT value FROM settings WHERE key = ?');
  const upsert = db.prepare(`
    INSERT INTO settings (key, value, updated_at) VALUES (@key, @value, @now)
    ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`);

  const read = (key) => {
    const row = getStmt.get(key);
    if (!row) return undefined;
    try {
      return JSON.parse(row.value);
    } catch {
      return undefined;
    }
  };
  const write = (key, value) => upsert.run({ key, value: JSON.stringify(value), now: v.nowIso() });

  return {
    DEFAULTS,

    getAll() {
      const out = {};
      for (const key of Object.keys(DEFAULTS)) {
        const stored = read(key);
        let value = DEFAULTS[key];
        if (stored !== undefined) {
          try {
            const legacy = LEGACY[key] && LEGACY[key][stored];
            value = RULES[key](legacy || stored);
          } catch {
            value = DEFAULTS[key]; // ignore values written by an incompatible version
          }
        }
        out[key] = value;
      }
      return out;
    },

    set(key, value) {
      if (!Object.prototype.hasOwnProperty.call(RULES, key)) v.fail('알 수 없는 설정입니다.');
      write(key, RULES[key](value));
      return this.getAll();
    },

    getInternal(key) {
      if (!INTERNAL.has(key)) v.fail('알 수 없는 설정입니다.');
      return read(key);
    },

    setInternal(key, value) {
      if (!INTERNAL.has(key)) v.fail('알 수 없는 설정입니다.');
      write(key, value);
    },
  };
}

module.exports = { createSettings, DEFAULTS };
