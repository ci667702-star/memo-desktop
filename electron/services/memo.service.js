'use strict';
/**
 * Memo business rules. Everything returned from here is safe to send over IPC:
 * list items never contain a locked memo's title, content or ciphertext.
 */
const enc = require('./encryption.service');
const v = require('./validate');
const { AppError, ErrorCodes } = require('../errors');

const DEFAULT_TITLE = '제목 없음';
const DEFAULT_CATEGORY = '일반';
const PREVIEW_CHARS = 160;

const aad = (id, field) => `rpd:memo:${id}:${field}`;

function toListItem(row, vault) {
  const locked = row.is_locked === 1;
  return {
    id: row.id,
    isLocked: locked,
    isFavorite: row.is_favorite === 1,
    category: row.category,
    title: locked ? null : row.title,
    preview: locked ? null : (row.content || '').slice(0, PREVIEW_CHARS),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    sessionOpen: locked ? vault.isSessionOpen(row.id) : false,
  };
}

function toDetail(row, title, content) {
  return {
    id: row.id,
    isLocked: row.is_locked === 1,
    isFavorite: row.is_favorite === 1,
    category: row.category,
    title,
    content,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function cleanFields(input) {
  const data = v.obj(input);
  return {
    title: v.text(data.title, { label: '제목', max: 200, fallback: DEFAULT_TITLE }),
    content: v.text(data.content, { label: '내용', max: 100000, trim: false }),
    category: v.text(data.category, { label: '카테고리', max: 30, fallback: DEFAULT_CATEGORY }),
  };
}

function createMemoService({ repo, vault }) {
  const find = (rawId) => {
    const id = v.id(rawId);
    const row = repo.findById(id);
    if (!row) throw new AppError(ErrorCodes.NOT_FOUND, '메모를 찾을 수 없습니다. 이미 삭제되었을 수 있습니다.');
    return row;
  };

  const decryptRow = (row, key) =>
    toDetail(row, enc.decrypt(key, row.encrypted_title, aad(row.id, 'title')), enc.decrypt(key, row.encrypted_content, aad(row.id, 'content')));

  const encryptedFields = (id, key, title, content) => ({
    title: null,
    content: null,
    is_locked: 1,
    encrypted_title: enc.encrypt(key, title, aad(id, 'title')),
    encrypted_content: enc.encrypt(key, content, aad(id, 'content')),
  });

  const requireOpen = (row) => {
    if (!vault.isSessionOpen(row.id)) throw new AppError(ErrorCodes.LOCKED, '잠긴 메모입니다. 비밀번호를 입력해 열어 주세요.');
    return vault.sessionKey();
  };

  return {
    list(filters = {}) {
      const f = v.obj(filters);
      const rows = repo.list({
        query: v.text(f.query, { label: '검색어', max: 100 }),
        category: v.text(f.category, { label: '카테고리', max: 30 }),
        favoritesOnly: v.bool(f.favoritesOnly),
      });
      return rows.map((r) => toListItem(r, vault));
    },

    recent(limit = 5) {
      return repo.recent(Math.min(Math.max(Number(limit) || 5, 1), 50)).map((r) => toListItem(r, vault));
    },

    categories: () => repo.categories(),

    get(rawId) {
      const row = find(rawId);
      if (row.is_locked !== 1) return toDetail(row, row.title, row.content);
      return decryptRow(row, requireOpen(row));
    },

    async create(input) {
      const data = v.obj(input);
      const fields = cleanFields(data);
      const now = v.nowIso();
      const isFavorite = v.bool(data.isFavorite);
      if (!v.bool(data.locked)) {
        const id = repo.insert({ ...fields, is_favorite: isFavorite, is_locked: 0, now });
        return this.get(id);
      }
      const key = await vault.unlockKey(data.password);
      try {
        const id = repo.insert({ category: fields.category, is_favorite: isFavorite, is_locked: 1, now });
        repo.update(id, encryptedFields(id, key, fields.title, fields.content), now, { touch: false });
        return toListItem(repo.findById(id), vault);
      } finally {
        key.fill(0);
      }
    },

    update(rawId, input) {
      const row = find(rawId);
      const data = v.obj(input);
      const fields = cleanFields(data);
      const now = v.nowIso();
      const extra = data.isFavorite === undefined ? {} : { is_favorite: v.bool(data.isFavorite) ? 1 : 0 };
      if (row.is_locked !== 1) {
        repo.update(row.id, { ...fields, ...extra }, now);
        return this.get(row.id);
      }
      const key = requireOpen(row);
      repo.update(row.id, { ...encryptedFields(row.id, key, fields.title, fields.content), category: fields.category, ...extra }, now);
      return decryptRow(repo.findById(row.id), key);
    },

    setFavorite(rawId, value) {
      const row = find(rawId);
      repo.update(row.id, { is_favorite: v.bool(value) ? 1 : 0 }, v.nowIso(), { touch: false });
      return toListItem(repo.findById(row.id), vault);
    },

    /** Turns a plain memo into an encrypted, locked memo. */
    async lock(rawId, password) {
      const row = find(rawId);
      if (row.is_locked === 1) return toListItem(row, vault);
      const key = await vault.unlockKey(password);
      try {
        repo.update(row.id, encryptedFields(row.id, key, row.title || DEFAULT_TITLE, row.content || ''), v.nowIso());
      } finally {
        key.fill(0);
      }
      repo.scrub();
      return toListItem(repo.findById(row.id), vault);
    },

    /** Permanently removes the lock: decrypts and stores the memo as plain text again. */
    async removeLock(rawId, password) {
      const row = find(rawId);
      if (row.is_locked !== 1) return this.get(row.id);
      const key = await vault.unlockKey(password);
      try {
        const detail = decryptRow(row, key);
        repo.update(
          row.id,
          { title: detail.title, content: detail.content, is_locked: 0, encrypted_title: null, encrypted_content: null },
          v.nowIso()
        );
      } finally {
        key.fill(0);
      }
      vault.closeSession(row.id);
      return this.get(row.id);
    },

    /** Opens one locked memo for this session after checking the password. */
    async unlock(rawId, password) {
      const row = find(rawId);
      if (row.is_locked !== 1) return toDetail(row, row.title, row.content);
      const key = await vault.unlockKey(password);
      try {
        const detail = decryptRow(row, key);
        vault.openSession(row.id, key);
        return detail;
      } finally {
        key.fill(0);
      }
    },

    relock(rawId) {
      vault.closeSession(v.id(rawId));
    },

    remove(rawId) {
      const row = find(rawId);
      if (row.is_locked === 1) requireOpen(row);
      repo.softDelete(row.id, v.nowIso());
      vault.closeSession(row.id);
    },
  };
}

module.exports = { createMemoService, toListItem };
