'use strict';

module.exports = {
  version: 1,
  name: 'initial_schema',
  up(db) {
    db.exec(`
      CREATE TABLE memos (
        id                INTEGER PRIMARY KEY AUTOINCREMENT,
        title             TEXT,
        content           TEXT,
        category          TEXT    NOT NULL DEFAULT '일반',
        is_favorite       INTEGER NOT NULL DEFAULT 0 CHECK (is_favorite IN (0, 1)),
        is_locked         INTEGER NOT NULL DEFAULT 0 CHECK (is_locked IN (0, 1)),
        encrypted_title   TEXT,
        encrypted_content TEXT,
        created_at        TEXT    NOT NULL,
        updated_at        TEXT    NOT NULL,
        deleted_at        TEXT,
        -- a locked memo may never keep plaintext; an open memo never keeps ciphertext
        CHECK (
          (is_locked = 0 AND encrypted_title IS NULL AND encrypted_content IS NULL)
          OR (is_locked = 1 AND title IS NULL AND content IS NULL)
        )
      );
      CREATE INDEX idx_memos_deleted ON memos (deleted_at);
      CREATE INDEX idx_memos_created ON memos (created_at);

      CREATE TABLE todos (
        id           INTEGER PRIMARY KEY AUTOINCREMENT,
        title        TEXT    NOT NULL,
        description  TEXT    NOT NULL DEFAULT '',
        is_completed INTEGER NOT NULL DEFAULT 0 CHECK (is_completed IN (0, 1)),
        priority     TEXT    NOT NULL DEFAULT 'NORMAL' CHECK (priority IN ('HIGH', 'NORMAL', 'LOW')),
        category     TEXT    NOT NULL DEFAULT '일반',
        due_date     TEXT,
        created_at   TEXT    NOT NULL,
        updated_at   TEXT    NOT NULL,
        completed_at TEXT,
        deleted_at   TEXT
      );
      CREATE INDEX idx_todos_due ON todos (due_date);
      CREATE INDEX idx_todos_deleted ON todos (deleted_at);

      CREATE TABLE diaries (
        id         INTEGER PRIMARY KEY AUTOINCREMENT,
        title      TEXT NOT NULL,
        content    TEXT NOT NULL DEFAULT '',
        mood       TEXT NOT NULL DEFAULT 'NORMAL'
                   CHECK (mood IN ('HAPPY', 'NORMAL', 'SAD', 'ANGRY', 'EXCITED', 'TIRED')),
        tags       TEXT NOT NULL DEFAULT '[]',
        entry_date TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        deleted_at TEXT
      );
      CREATE INDEX idx_diaries_entry ON diaries (entry_date);
      CREATE INDEX idx_diaries_deleted ON diaries (deleted_at);

      CREATE TABLE settings (
        id         INTEGER PRIMARY KEY AUTOINCREMENT,
        key        TEXT NOT NULL UNIQUE,
        value      TEXT,
        updated_at TEXT NOT NULL
      );

      -- single-row table holding the memo-lock password verifier and the wrapped data key
      CREATE TABLE vault (
        id            INTEGER PRIMARY KEY CHECK (id = 1),
        verifier_hash TEXT NOT NULL,
        verifier_salt TEXT NOT NULL,
        kdf_salt      TEXT NOT NULL,
        kdf_params    TEXT NOT NULL,
        wrapped_key   TEXT NOT NULL,
        created_at    TEXT NOT NULL,
        updated_at    TEXT NOT NULL
      );
    `);
  },
};
