'use strict';
const v = require('../../services/validate');
const { AppError, ErrorCodes } = require('../../errors');

const MOODS = ['HAPPY', 'NORMAL', 'SAD', 'ANGRY', 'EXCITED', 'TIRED'];
const MAX_TAGS = 10;
const MAX_TAG_CHARS = 20;
const EXCERPT_CHARS = 140;

function parseTags(json) {
  try {
    const arr = JSON.parse(json || '[]');
    return Array.isArray(arr) ? arr : [];
  } catch {
    return [];
  }
}

const toDto = (r) => ({
  id: r.id,
  title: r.title,
  content: r.content,
  mood: r.mood,
  tags: parseTags(r.tags),
  entryDate: r.entry_date,
  createdAt: r.created_at,
  updatedAt: r.updated_at,
});

const toListItem = (r) => {
  const { content, ...rest } = toDto(r);
  return { ...rest, excerpt: content.slice(0, EXCERPT_CHARS) };
};

function normalizeTags(input) {
  let raw = input;
  if (raw === undefined || raw === null) raw = [];
  if (typeof raw === 'string') raw = raw.split(',');
  if (!Array.isArray(raw)) v.fail('태그 형식이 올바르지 않습니다.');
  const seen = new Set();
  const tags = [];
  for (const item of raw) {
    if (typeof item !== 'string') v.fail('태그 형식이 올바르지 않습니다.');
    const tag = item.trim().replace(/^#+/, '').replace(/["\\]/g, '').trim();
    if (!tag) continue;
    if (tag.length > MAX_TAG_CHARS) v.fail(`태그는 ${MAX_TAG_CHARS}자 이하로 입력해 주세요.`);
    const key = tag.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    tags.push(tag);
  }
  if (tags.length > MAX_TAGS) v.fail(`태그는 최대 ${MAX_TAGS}개까지 붙일 수 있습니다.`);
  return tags;
}

function clean(input) {
  const entryDate = v.date(input.entryDate, { label: '일기 날짜' });
  return {
    title: v.text(input.title, { label: '제목', max: 200, fallback: `${entryDate.replace(/-/g, '.')} 일기` }),
    content: v.text(input.content, { label: '본문', max: 100000, trim: false }),
    mood: v.oneOf(input.mood, MOODS, { label: '기분', fallback: 'NORMAL' }),
    tags: JSON.stringify(normalizeTags(input.tags)),
    entry_date: entryDate,
  };
}

function createDiaryRepo(db) {
  const byId = db.prepare('SELECT * FROM diaries WHERE id = ? AND deleted_at IS NULL');

  const find = (rawId) => {
    const row = byId.get(v.id(rawId));
    if (!row) throw new AppError(ErrorCodes.NOT_FOUND, '일기를 찾을 수 없습니다. 이미 삭제되었을 수 있습니다.');
    return row;
  };

  return {
    MOODS,

    get: (rawId) => toDto(find(rawId)),

    list(filters = {}) {
      const f = v.obj(filters);
      const where = ['deleted_at IS NULL'];
      const params = {};
      const query = v.text(f.query, { max: 100 });
      if (query) {
        where.push("(title LIKE @q ESCAPE '\\' OR content LIKE @q ESCAPE '\\' OR tags LIKE @q ESCAPE '\\')");
        params.q = v.likePattern(query);
      }
      const date = v.date(f.date, { nullable: true });
      if (date) {
        where.push('entry_date = @date');
        params.date = date;
      }
      const month = v.month(f.month);
      if (month) {
        where.push('entry_date LIKE @month');
        params.month = `${month}-%`;
      }
      if (f.mood) {
        where.push('mood = @mood');
        params.mood = v.oneOf(f.mood, MOODS, { label: '기분' });
      }
      const tag = v.text(f.tag, { max: MAX_TAG_CHARS });
      if (tag) {
        where.push('EXISTS (SELECT 1 FROM json_each(diaries.tags) WHERE value = @tag)');
        params.tag = tag;
      }
      return db
        .prepare(`SELECT * FROM diaries WHERE ${where.join(' AND ')} ORDER BY entry_date DESC, created_at DESC, id DESC`)
        .all(params)
        .map(toListItem);
    },

    recent(limit = 3) {
      return db
        .prepare('SELECT * FROM diaries WHERE deleted_at IS NULL ORDER BY entry_date DESC, created_at DESC, id DESC LIMIT ?')
        .all(Math.min(Math.max(Number(limit) || 3, 1), 50))
        .map(toListItem);
    },

    create(input) {
      const data = clean(v.obj(input));
      const now = v.nowIso();
      const info = db
        .prepare(
          `INSERT INTO diaries (title, content, mood, tags, entry_date, created_at, updated_at)
           VALUES (@title, @content, @mood, @tags, @entry_date, @now, @now)`
        )
        .run({ ...data, now });
      return toDto(byId.get(Number(info.lastInsertRowid)));
    },

    update(rawId, input) {
      const row = find(rawId);
      const data = clean({ ...toDto(row), ...v.obj(input) });
      db.prepare(
        `UPDATE diaries SET title = @title, content = @content, mood = @mood, tags = @tags,
           entry_date = @entry_date, updated_at = @now WHERE id = @id`
      ).run({ ...data, id: row.id, now: v.nowIso() });
      return toDto(byId.get(row.id));
    },

    remove(rawId) {
      const row = find(rawId);
      db.prepare('UPDATE diaries SET deleted_at = ? WHERE id = ?').run(v.nowIso(), row.id);
    },

    calendar(month) {
      const m = v.month(month, { nullable: false });
      return db
        .prepare(
          `SELECT d.entry_date AS date, COUNT(*) AS count,
             (SELECT mood FROM diaries x WHERE x.entry_date = d.entry_date AND x.deleted_at IS NULL
              ORDER BY x.created_at DESC, x.id DESC LIMIT 1) AS mood
           FROM diaries d WHERE d.deleted_at IS NULL AND d.entry_date LIKE ?
           GROUP BY d.entry_date ORDER BY d.entry_date`
        )
        .all(`${m}-%`);
    },

    tags() {
      return db
        .prepare(
          `SELECT j.value AS tag, COUNT(*) AS count FROM diaries, json_each(diaries.tags) j
           WHERE diaries.deleted_at IS NULL GROUP BY j.value ORDER BY count DESC, tag LIMIT 50`
        )
        .all();
    },

    /** Full entries for export, oldest first. */
    getMany(ids) {
      if (!Array.isArray(ids) || ids.length === 0) v.fail('내보낼 일기를 선택해 주세요.');
      if (ids.length > 5000) v.fail('한 번에 내보낼 수 있는 일기 수를 넘었습니다.');
      const clean = [...new Set(ids.map((i) => v.id(i)))];
      const marks = clean.map(() => '?').join(',');
      return db
        .prepare(`SELECT * FROM diaries WHERE deleted_at IS NULL AND id IN (${marks}) ORDER BY entry_date ASC, created_at ASC, id ASC`)
        .all(...clean)
        .map(toDto);
    },

    getAll() {
      return db
        .prepare('SELECT * FROM diaries WHERE deleted_at IS NULL ORDER BY entry_date ASC, created_at ASC, id ASC')
        .all()
        .map(toDto);
    },
  };
}

module.exports = { createDiaryRepo, MOODS };
