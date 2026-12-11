'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { makeTempDir } = require('./helpers');
const { openDatabase } = require('../electron/database/db');
const { createTodoRepo } = require('../electron/database/repositories/todo.repo');

function setup() {
  const db = openDatabase(path.join(makeTempDir(), 't.db'));
  return { db, todos: createTodoRepo(db) };
}

test('creates a todo with defaults and rejects an empty title', () => {
  const { todos } = setup();
  const t = todos.create({ title: '  운동하기 ', dueDate: '2026-12-11' });
  assert.equal(t.title, '운동하기');
  assert.equal(t.priority, 'NORMAL');
  assert.equal(t.category, '일반');
  assert.equal(t.isCompleted, false);
  assert.equal(t.dueDate, '2026-12-11');
  assert.throws(() => todos.create({ title: '   ' }), (e) => e.code === 'VALIDATION');
});

test('rejects unknown priorities and impossible dates', () => {
  const { todos } = setup();
  assert.throws(() => todos.create({ title: 'x', priority: 'URGENT' }), (e) => e.code === 'VALIDATION');
  assert.throws(() => todos.create({ title: 'x', dueDate: '2026-02-30' }), (e) => e.code === 'VALIDATION');
});

test('update changes fields; toggle sets and clears completed_at', () => {
  const { todos } = setup();
  const t = todos.create({ title: 'a' });
  const u = todos.update(t.id, { title: 'b', description: '메모', priority: 'HIGH', category: '공부', dueDate: null });
  assert.equal(u.title, 'b');
  assert.equal(u.priority, 'HIGH');
  assert.equal(u.dueDate, null);
  const done = todos.toggle(t.id, true);
  assert.equal(done.isCompleted, true);
  assert.ok(done.completedAt);
  const undone = todos.toggle(t.id, false);
  assert.equal(undone.isCompleted, false);
  assert.equal(undone.completedAt, null);
});

test('status, date, category and query filters', () => {
  const { todos } = setup();
  const a = todos.create({ title: '오늘 일', dueDate: '2026-12-11', category: '업무' });
  todos.create({ title: '내일 일', dueDate: '2026-12-12' });
  todos.create({ title: '날짜 없음' });
  todos.toggle(a.id, true);
  assert.equal(todos.list({}).length, 3);
  assert.deepEqual(todos.list({ status: 'done' }).map((t) => t.title), ['오늘 일']);
  assert.equal(todos.list({ status: 'active' }).length, 2);
  assert.deepEqual(todos.list({ date: '2026-12-12' }).map((t) => t.title), ['내일 일']);
  assert.deepEqual(todos.list({ category: '업무' }).map((t) => t.title), ['오늘 일']);
  assert.deepEqual(todos.list({ query: '없음' }).map((t) => t.title), ['날짜 없음']);
});

test('active todos sort first, then by priority', () => {
  const { todos } = setup();
  const low = todos.create({ title: 'low', priority: 'LOW' });
  todos.create({ title: 'high', priority: 'HIGH' });
  todos.create({ title: 'normal' });
  const doneHigh = todos.create({ title: 'done-high', priority: 'HIGH' });
  todos.toggle(doneHigh.id, true);
  assert.deepEqual(todos.list({}).map((t) => t.title), ['high', 'normal', 'low', 'done-high']);
  assert.ok(low);
});

test('stats count today and overall; calendar groups by due date', () => {
  const { todos } = setup();
  const a = todos.create({ title: 'a', dueDate: '2026-12-11' });
  todos.create({ title: 'b', dueDate: '2026-12-11' });
  todos.create({ title: 'c', dueDate: '2026-12-01' });
  todos.toggle(a.id, true);
  assert.deepEqual(todos.stats('2026-12-11'), { todayTotal: 2, todayDone: 1, activeTotal: 2, doneTotal: 1, overdue: 1 });
  assert.deepEqual(todos.calendar('2026-12'), [
    { date: '2026-12-01', total: 1, done: 0 },
    { date: '2026-12-11', total: 2, done: 1 },
  ]);
});

test('removed todos disappear from lists', () => {
  const { todos } = setup();
  const t = todos.create({ title: 'bye' });
  todos.remove(t.id);
  assert.equal(todos.list({}).length, 0);
  assert.throws(() => todos.get(t.id), (e) => e.code === 'NOT_FOUND');
});
