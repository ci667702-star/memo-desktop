'use strict';
/**
 * ARCHIVE: one chronological stream of memos, diary entries and completed todos.
 * Locked memos appear only as dated placeholders (no title/excerpt) and are
 * excluded from text search because their text exists only as ciphertext.
 */
const v = require('../../services/validate');

const TYPES = ['all', 'memo', 'diary', 'todo'];
const EXCERPT = 120;

function parseTags(json) {
  try {
    const t = JSON.parse(json || '[]');
    return Array.isArray(t) ? t : [];
  } catch {
    return [];
  }
}

function createArchiveRepo(db) {
  function collect(type, query) {
    const items = [];
    const q = query ? v.likePattern(query) : null;

    if (type === 'all' || type === 'memo') {
      const sql = q
        ? "SELECT * FROM memos WHERE deleted_at IS NULL AND is_locked = 0 AND (title LIKE @q ESCAPE '\\' OR content LIKE @q ESCAPE '\\')"
        : 'SELECT * FROM memos WHERE deleted_at IS NULL';
      for (const r of db.prepare(sql).all(q ? { q } : {})) {
        const locked = r.is_locked === 1;
        items.push({
          kind: 'memo',
          id: r.id,
          title: locked ? null : r.title,
          excerpt: locked ? null : (r.content || '').slice(0, EXCERPT),
          locked,
          category: r.category,
          day: v.localDate(new Date(r.created_at)),
          time: r.created_at,
        });
      }
    }

    if (type === 'all' || type === 'diary') {
      const sql = q
        ? "SELECT * FROM diaries WHERE deleted_at IS NULL AND (title LIKE @q ESCAPE '\\' OR content LIKE @q ESCAPE '\\' OR tags LIKE @q ESCAPE '\\')"
        : 'SELECT * FROM diaries WHERE deleted_at IS NULL';
      for (const r of db.prepare(sql).all(q ? { q } : {})) {
        items.push({
          kind: 'diary',
          id: r.id,
          title: r.title,
          excerpt: r.content.slice(0, EXCERPT),
          locked: false,
          mood: r.mood,
          tags: parseTags(r.tags),
          day: r.entry_date,
          time: r.created_at,
        });
      }
    }

    if (type === 'all' || type === 'todo') {
      const base = 'SELECT * FROM todos WHERE deleted_at IS NULL AND is_completed = 1 AND completed_at IS NOT NULL';
      const sql = q ? `${base} AND (title LIKE @q ESCAPE '\\' OR description LIKE @q ESCAPE '\\')` : base;
      for (const r of db.prepare(sql).all(q ? { q } : {})) {
        items.push({
          kind: 'todo',
          id: r.id,
          title: r.title,
          excerpt: r.description.slice(0, EXCERPT),
          locked: false,
          priority: r.priority,
          category: r.category,
          day: v.localDate(new Date(r.completed_at)),
          time: r.completed_at,
        });
      }
    }

    items.sort((a, b) => (a.day === b.day ? b.time.localeCompare(a.time) : b.day.localeCompare(a.day)));
    return items;
  }

  return {
    list(filters = {}) {
      const f = v.obj(filters);
      const type = v.oneOf(f.type, TYPES, { label: '종류', fallback: 'all' });
      const month = v.month(f.month);
      const query = v.text(f.query, { label: '검색어', max: 100 });
      const items = collect(type, query);
      return month ? items.filter((i) => i.day.startsWith(month)) : items;
    },

    months() {
      const counts = new Map();
      for (const item of collect('all', null)) {
        const m = item.day.slice(0, 7);
        counts.set(m, (counts.get(m) || 0) + 1);
      }
      return [...counts.entries()].sort((a, b) => b[0].localeCompare(a[0])).map(([month, count]) => ({ month, count }));
    },
  };
}

module.exports = { createArchiveRepo };
