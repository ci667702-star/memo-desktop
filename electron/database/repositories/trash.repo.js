'use strict';
/** RECYCLE BIN for soft-deleted memos, todos and diary entries. */
const v = require('../../services/validate');
const { AppError, ErrorCodes } = require('../../errors');

const TABLES = { memo: 'memos', todo: 'todos', diary: 'diaries' };
const DAY_MS = 86400000;

function tableFor(kind) {
  const table = TABLES[kind];
  if (!table) v.fail('알 수 없는 항목 종류입니다.');
  return table;
}

function createTrashRepo(db) {
  return {
    list({ retentionDays = 30, now = Date.now() } = {}) {
      const rows = [
        ...db
          .prepare('SELECT id, title, is_locked, deleted_at FROM memos WHERE deleted_at IS NOT NULL')
          .all()
          .map((r) => ({ kind: 'memo', id: r.id, title: r.is_locked === 1 ? null : r.title, locked: r.is_locked === 1, deletedAt: r.deleted_at })),
        ...db
          .prepare('SELECT id, title, deleted_at FROM todos WHERE deleted_at IS NOT NULL')
          .all()
          .map((r) => ({ kind: 'todo', id: r.id, title: r.title, locked: false, deletedAt: r.deleted_at })),
        ...db
          .prepare('SELECT id, title, deleted_at FROM diaries WHERE deleted_at IS NOT NULL')
          .all()
          .map((r) => ({ kind: 'diary', id: r.id, title: r.title, locked: false, deletedAt: r.deleted_at })),
      ];
      for (const r of rows) {
        const age = Math.floor((now - Date.parse(r.deletedAt)) / DAY_MS);
        r.daysLeft = Math.max(0, retentionDays - age);
      }
      return rows.sort((a, b) => b.deletedAt.localeCompare(a.deletedAt));
    },

    restore(kind, rawId) {
      const changes = db.prepare(`UPDATE ${tableFor(kind)} SET deleted_at = NULL WHERE id = ? AND deleted_at IS NOT NULL`).run(v.id(rawId)).changes;
      if (!changes) throw new AppError(ErrorCodes.NOT_FOUND, '휴지통에서 항목을 찾을 수 없습니다.');
    },

    purge(kind, rawId) {
      const changes = db.prepare(`DELETE FROM ${tableFor(kind)} WHERE id = ? AND deleted_at IS NOT NULL`).run(v.id(rawId)).changes;
      if (!changes) throw new AppError(ErrorCodes.NOT_FOUND, '휴지통에서 항목을 찾을 수 없습니다.');
    },

    empty() {
      return db.transaction(() =>
        Object.values(TABLES).reduce((n, t) => n + db.prepare(`DELETE FROM ${t} WHERE deleted_at IS NOT NULL`).run().changes, 0)
      )();
    },

    purgeExpired(retentionDays, now = Date.now()) {
      const cutoff = new Date(now - Number(retentionDays) * DAY_MS).toISOString();
      return db.transaction(() =>
        Object.values(TABLES).reduce(
          (n, t) => n + db.prepare(`DELETE FROM ${t} WHERE deleted_at IS NOT NULL AND deleted_at < ?`).run(cutoff).changes,
          0
        )
      )();
    },
  };
}

module.exports = { createTrashRepo };
