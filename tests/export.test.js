'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { makeTempDir } = require('./helpers');
const exp = require('../electron/services/export.service');

const entry = (over = {}) => ({
  id: 1,
  title: '첫 일기',
  content: '첫 줄\n둘째 줄',
  mood: 'HAPPY',
  tags: ['산책', '카페'],
  entryDate: '2026-12-10',
  createdAt: '2026-12-10T03:00:00.000Z',
  updatedAt: '2026-12-10T04:00:00.000Z',
  ...over,
});

test('TXT contains title, date, mood, tags and body with Windows line endings', () => {
  const txt = exp.buildTxt([entry()]);
  assert.match(txt, /제목: 첫 일기/);
  assert.match(txt, /날짜: 2026년 12월 10일 \(목\)/);
  assert.match(txt, /기분: HAPPY \(행복\)/);
  assert.match(txt, /태그: #산책 #카페/);
  assert.match(txt, /첫 줄\r\n둘째 줄/);
  assert.ok(!/[^\r]\n/.test(txt), 'every newline must be CRLF');
});

test('TXT shows (없음) for entries without tags and separates several entries', () => {
  const txt = exp.buildTxt([entry(), entry({ id: 2, title: '둘째', tags: [] })]);
  assert.match(txt, /태그: \(없음\)/);
  assert.equal((txt.match(/제목: /g) || []).length, 2);
  assert.match(txt, /일기 2편/);
});

test('writeTxt writes UTF-8 with a BOM so Windows apps read Korean correctly', async () => {
  const file = path.join(makeTempDir(), 'out.txt');
  await exp.writeTxt(file, '한글');
  const buf = fs.readFileSync(file);
  assert.deepEqual([...buf.subarray(0, 3)], [0xef, 0xbb, 0xbf]);
  assert.equal(buf.subarray(3).toString('utf8'), '한글');
});

test('file names are sanitized for Windows', () => {
  assert.equal(exp.sanitizeFileName('a/b:c*?"<>|d'), 'abcd');
  assert.equal(exp.sanitizeFileName('  hello   world . '), 'hello_world');
  assert.equal(exp.sanitizeFileName('CON'), '_CON');
  assert.equal(exp.sanitizeFileName('???'), 'diary');
  assert.ok(exp.sanitizeFileName('가'.repeat(100)).length <= 40);
});

test('default export names describe scope, date and format', () => {
  const now = new Date(2026, 11, 11, 9, 5);
  assert.equal(exp.defaultExportName({ scope: 'single', format: 'txt', diaries: [entry({ title: '여행: 부산/바다' })], now }), 'diary_2026-12-10_여행_부산바다.txt');
  assert.equal(exp.defaultExportName({ scope: 'selected', format: 'pdf', diaries: [entry(), entry()], now }), 'diary_selected_2편_20261211.pdf');
  assert.equal(exp.defaultExportName({ scope: 'all', format: 'pdf', diaries: [entry()], now }), 'diary_all_20261211.pdf');
});

test('PDF HTML escapes user content and includes mood icon, tags and page breaks', () => {
  const html = exp.buildPdfHtml([entry({ title: '<script>alert(1)</script>' }), entry({ id: 2 })], { fontCss: '' });
  assert.ok(!html.includes('<script>alert(1)</script>'));
  assert.ok(html.includes('&lt;script&gt;alert(1)&lt;/script&gt;'));
  assert.match(html, /<svg[^>]*class="mood"/);
  assert.match(html, /#산책/);
  assert.equal((html.match(/class="entry/g) || []).length, 2);
  assert.match(html, /break-before: page/);
  assert.match(html, /<meta http-equiv="Content-Security-Policy"/);
});
