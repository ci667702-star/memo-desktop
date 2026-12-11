'use strict';
const v = require('../../services/validate');
const { AppError, ErrorCodes } = require('../../errors');

const PRIORITIES = ['HIGH', 'NORMAL', 'LOW'];
const STATUSES = ['all', 'active', 'done'];

const toDto = (r) => ({
  id: r.id,
  title: r.title,
  description: r.description,
  isCompleted: r.is_completed === 1,
  priority: r.priority,
  category: r.category,
  dueDate: r.due_date,
  createdAt: r.created_at,
  updatedAt: r.updated_at,
  completedAt: r.completed_at,
});

function clean(input) {
  return {
    title: v.text(input.title, { label: '할 일', max: 200, required: true }),
    description: v.text(input.description, { label: '설명', max: 2000 }),
    priority: v.oneOf(input.priority, PRIORITIES, { label: '우선순위', fallback: 'NORMAL' }),
    category: v.text(input.category, { label: '카테고리', max: 30, fallback: '일반' }),
    due_date: v.date(input.dueDate, { label: '마감일', nullable: true }),
  };
}

function createTodoRepo(db) {
  const byId = db.prepare('SELECT * FROM todos WHERE id = ? AND deleted_at IS NULL');

  const find = (rawId) => {
    const row = byId.get(v.id(rawId));
    if (!row) throw new AppError(ErrorCodes.NOT_FOUND, '할 일을 찾을 수 없습니다. 이미 삭제되었을 수 있습니다.');
    return row;
  };

  return {
    PRIORITIES,

    get: (rawId) => toDto(find(rawId)),

    list(filters = {}) {
      const f = v.obj(filters);
      const status = v.oneOf(f.status, STATUSES, { label: '상태', fallback: 'all' });
      const where = ['deleted_at IS NULL'];
      const params = {};
      if (status === 'active') where.push('is_completed = 0');
      if (status === 'done') where.push('is_completed = 1');
      const date = v.date(f.date, { nullable: true });
      if (date) {
        where.push('due_date = @date');
        params.date = date;
      }
      const category = v.text(f.category, { max: 30 });
      if (category) {
        where.push('category = @category');
        params.category = category;
      }
      const query = v.text(f.query, { max: 100 });
      if (query) {
        where.push("(title LIKE @q ESCAPE '\\' OR description LIKE @q ESCAPE '\\')");
        params.q = v.likePattern(query);
      }
      return db
        .prepare(
          `SELECT * FROM todos WHERE ${where.join(' AND ')}
           ORDER BY is_completed ASC,
                    CASE priority WHEN 'HIGH' THEN 0 WHEN 'NORMAL' THEN 1 ELSE 2 END,
                    due_date IS NULL, due_date ASC, id DESC`
        )
        .all(params)
        .map(toDto);
    },

    create(input) {
      const data = clean(v.obj(input));
      const now = v.nowIso();
      const info = db
        .prepare(
          `INSERT INTO todos (title, description, priority, category, due_date, created_at, updated_at)
           VALUES (@title, @description, @priority, @category, @due_date, @now, @now)`
        )
        .run({ ...data, now });
      return toDto(byId.get(Number(info.lastInsertRowid)));
    },

    update(rawId, input) {
      const row = find(rawId);
      const current = toDto(row);
      const data = clean({ ...current, ...v.obj(input) });
      db.prepare(
        `UPDATE todos SET title = @title, description = @description, priority = @priority, category = @category,
           due_date = @due_date, updated_at = @now WHERE id = @id`
      ).run({ ...data, id: row.id, now: v.nowIso() });
      return toDto(byId.get(row.id));
    },

    toggle(rawId, completed) {
      const row = find(rawId);
      const next = completed === undefined ? row.is_completed !== 1 : v.bool(completed);
      const now = v.nowIso();
      db.prepare('UPDATE todos SET is_completed = ?, completed_at = ?, updated_at = ? WHERE id = ?').run(
        next ? 1 : 0,
        next ? now : null,
        now,
        row.id
      );
      return toDto(byId.get(row.id));
    },

    remove(rawId) {
      const row = find(rawId);
      db.prepare('UPDATE todos SET deleted_at = ? WHERE id = ?').run(v.nowIso(), row.id);
    },

    categories() {
      return db
        .prepare('SELECT DISTINCT category FROM todos WHERE deleted_at IS NULL ORDER BY category')
        .all()
        .map((r) => r.category);
    },

    stats(today = v.localDate()) {
      const day = v.date(today);
      const r = db
        .prepare(
          `SELECT
             SUM(CASE WHEN due_date = @day THEN 1 ELSE 0 END) AS todayTotal,
             SUM(CASE WHEN due_date = @day AND is_completed = 1 THEN 1 ELSE 0 END) AS todayDone,
             SUM(CASE WHEN is_completed = 0 THEN 1 ELSE 0 END) AS activeTotal,
             SUM(CASE WHEN is_completed = 1 THEN 1 ELSE 0 END) AS doneTotal,
             SUM(CASE WHEN is_completed = 0 AND due_date < @day THEN 1 ELSE 0 END) AS overdue
           FROM todos WHERE deleted_at IS NULL`
        )
        .get({ day });
      return {
        todayTotal: r.todayTotal || 0,
        todayDone: r.todayDone || 0,
        activeTotal: r.activeTotal || 0,
        doneTotal: r.doneTotal || 0,
        overdue: r.overdue || 0,
      };
    },

    calendar(month) {
      const m = v.month(month, { nullable: false });
      return db
        .prepare(
          `SELECT due_date AS date, COUNT(*) AS total, SUM(is_completed) AS done
           FROM todos WHERE deleted_at IS NULL AND due_date LIKE ? GROUP BY due_date ORDER BY due_date`
        )
        .all(`${m}-%`)
        .map((r) => ({ date: r.date, total: r.total, done: r.done || 0 }));
    },
  };
}

module.exports = { createTodoRepo, PRIORITIES };
