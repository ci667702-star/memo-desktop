'use strict';
const { likePattern } = require('../../services/validate');

const COLUMNS = ['title', 'content', 'category', 'is_favorite', 'is_locked', 'encrypted_title', 'encrypted_content'];

function createMemoRepo(db) {
  const insertStmt = db.prepare(`
    INSERT INTO memos (title, content, category, is_favorite, is_locked, encrypted_title, encrypted_content, created_at, updated_at)
    VALUES (@title, @content, @category, @is_favorite, @is_locked, @encrypted_title, @encrypted_content, @now, @now)`);
  const byId = db.prepare('SELECT * FROM memos WHERE id = ? AND deleted_at IS NULL');

  return {
    insert(row) {
      const full = Object.fromEntries(COLUMNS.map((c) => [c, row[c] ?? null]));
      full.is_favorite = row.is_favorite ? 1 : 0;
      full.is_locked = row.is_locked ? 1 : 0;
      full.category = row.category;
      return Number(insertStmt.run({ ...full, now: row.now }).lastInsertRowid);
    },

    /** Updates the given columns (whitelisted) and bumps updated_at unless touch === false. */
    update(id, fields, now, { touch = true } = {}) {
      const keys = Object.keys(fields).filter((k) => COLUMNS.includes(k));
      if (keys.length === 0) return;
      const sets = keys.map((k) => `${k} = @${k}`);
      if (touch) sets.push('updated_at = @now');
      db.prepare(`UPDATE memos SET ${sets.join(', ')} WHERE id = @id AND deleted_at IS NULL`).run({ ...fields, id, now });
    },

    findById: (id) => byId.get(id),

    list({ query, category, favoritesOnly, limit } = {}) {
      const where = ['deleted_at IS NULL'];
      const params = {};
      if (query) {
        // Locked memos have no plaintext columns, so they can never match a search.
        where.push("is_locked = 0 AND (title LIKE @q ESCAPE '\\' OR content LIKE @q ESCAPE '\\')");
        params.q = likePattern(query);
      }
      if (category) {
        where.push('category = @category');
        params.category = category;
      }
      if (favoritesOnly) where.push('is_favorite = 1');
      const lim = limit ? `LIMIT ${Number(limit)}` : '';
      return db
        .prepare(`SELECT * FROM memos WHERE ${where.join(' AND ')} ORDER BY is_favorite DESC, updated_at DESC, id DESC ${lim}`)
        .all(params);
    },

    recent(limit) {
      return db.prepare('SELECT * FROM memos WHERE deleted_at IS NULL ORDER BY updated_at DESC, id DESC LIMIT ?').all(limit);
    },

    categories() {
      return db
        .prepare('SELECT DISTINCT category FROM memos WHERE deleted_at IS NULL ORDER BY category')
        .all()
        .map((r) => r.category);
    },

    softDelete(id, now) {
      return db.prepare('UPDATE memos SET deleted_at = ? WHERE id = ? AND deleted_at IS NULL').run(now, id).changes;
    },

    /**
     * Folds the WAL into the main file and empties it. Older page versions in the WAL still
     * hold a memo's plaintext after it is locked; secure_delete then zeroes it in the file.
     */
    scrub() {
      db.pragma('wal_checkpoint(TRUNCATE)');
    },
  };
}

module.exports = { createMemoRepo };
