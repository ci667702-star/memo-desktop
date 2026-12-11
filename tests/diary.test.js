'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { makeTempDir } = require('./helpers');
const { openDatabase } = require('../electron/database/db');
const { createDiaryRepo } = require('../electron/database/repositories/diary.repo');

function setup() {
  const db = openDatabase(path.join(makeTempDir(), 'd.db'));
  return { db, diaries: createDiaryRepo(db) };
}

test('creates an entry with mood, normalized tags and entry date', () => {
  const { diaries } = setup();
  const d = diaries.create({
    title: '첫 일기',
    content: '오늘은 좋은 날',
    mood: 'HAPPY',
    tags: [' #산책 ', '산책', '카페', ''],
    entryDate: '2026-12-10',
  });
  assert.equal(d.title, '첫 일기');
  assert.equal(d.mood, 'HAPPY');
  assert.deepEqual(d.tags, ['산책', '카페']);
  assert.equal(d.entryDate, '2026-12-10');
  assert.ok(d.createdAt && d.updatedAt);
});

test('comma separated tags are accepted; too many or too long tags are rejected', () => {
  const { diaries } = setup();
  assert.deepEqual(diaries.create({ content: 'x', tags: 'a, b,#c', entryDate: '2026-12-10' }).tags, ['a', 'b', 'c']);
  const eleven = Array.from({ length: 11 }, (_, i) => `t${i}`);
  assert.throws(() => diaries.create({ content: 'x', tags: eleven, entryDate: '2026-12-10' }), (e) => e.code === 'VALIDATION');
  assert.throws(() => diaries.create({ content: 'x', tags: ['a'.repeat(21)], entryDate: '2026-12-10' }), (e) => e.code === 'VALIDATION');
});

test('missing title falls back to a dated title; unknown mood is rejected', () => {
  const { diaries } = setup();
  assert.equal(diaries.create({ content: 'x', entryDate: '2026-12-10' }).title, '2026.12.10 일기');
  assert.throws(() => diaries.create({ content: 'x', mood: 'BORED', entryDate: '2026-12-10' }), (e) => e.code === 'VALIDATION');
});

test('update edits fields and refreshes updated_at; remove hides the entry', async () => {
  const { diaries } = setup();
  const d = diaries.create({ title: 'a', content: 'b', entryDate: '2026-12-10' });
  await new Promise((r) => setTimeout(r, 5));
  const u = diaries.update(d.id, { title: 'a2', content: 'b2', mood: 'TIRED', tags: ['피곤'], entryDate: '2026-12-09' });
  assert.equal(u.title, 'a2');
  assert.equal(u.mood, 'TIRED');
  assert.equal(u.entryDate, '2026-12-09');
  assert.notEqual(u.updatedAt, d.updatedAt);
  diaries.remove(d.id);
  assert.equal(diaries.list({}).length, 0);
});

test('search covers title, content and tags; date, month, mood and tag filters work', () => {
  const { diaries } = setup();
  diaries.create({ title: '바다', content: '파도 소리', tags: ['여행'], mood: 'EXCITED', entryDate: '2026-11-30' });
  diaries.create({ title: '집', content: '청소', tags: ['일상'], mood: 'TIRED', entryDate: '2026-12-01' });
  assert.equal(diaries.list({ query: '파도' }).length, 1);
  assert.equal(diaries.list({ query: '여행' }).length, 1);
  assert.equal(diaries.list({ date: '2026-12-01' })[0].title, '집');
  assert.equal(diaries.list({ month: '2026-11' })[0].title, '바다');
  assert.equal(diaries.list({ mood: 'TIRED' })[0].title, '집');
  assert.equal(diaries.list({ tag: '일상' })[0].title, '집');
  assert.deepEqual(diaries.list({}).map((d) => d.title), ['집', '바다']);
});

test('calendar lists days with entries and their latest mood', () => {
  const { diaries } = setup();
  diaries.create({ content: 'a', mood: 'SAD', entryDate: '2026-12-03' });
  diaries.create({ content: 'b', mood: 'HAPPY', entryDate: '2026-12-03' });
  diaries.create({ content: 'c', mood: 'ANGRY', entryDate: '2026-11-03' });
  assert.deepEqual(diaries.calendar('2026-12'), [{ date: '2026-12-03', count: 2, mood: 'HAPPY' }]);
});

test('getMany returns full entries in date order for export', () => {
  const { diaries } = setup();
  const a = diaries.create({ content: 'first', entryDate: '2026-12-01' });
  const b = diaries.create({ content: 'second', entryDate: '2026-12-02' });
  assert.deepEqual(diaries.getMany([b.id, a.id]).map((d) => d.content), ['first', 'second']);
  assert.equal(diaries.getAll().length, 2);
});
