'use strict';
/**
 * Diary export. TXT is assembled here and written with Node's fs; PDF is laid
 * out as HTML and printed by Chromium (Electron `printToPDF`) with the bundled
 * Korean fonts embedded, so Hangul never falls back to tofu.
 */
const fs = require('node:fs/promises');
const fsSync = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const moods = require('../../shared/moods.json');

const CRLF = '\r\n';
const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'];
const RESERVED = /^(con|prn|aux|nul|com[0-9]|lpt[0-9])$/i;

function parseLocalDate(ymd) {
  const [y, m, d] = ymd.split('-').map(Number);
  return new Date(y, m - 1, d);
}

function formatKoreanDate(ymd) {
  const d = parseLocalDate(ymd);
  return `${d.getFullYear()}년 ${d.getMonth() + 1}월 ${d.getDate()}일 (${WEEKDAYS[d.getDay()]})`;
}

function formatStamp(iso) {
  const d = new Date(iso);
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

const moodText = (mood) => `${mood} (${moods.labels[mood] || mood})`;
const tagText = (tags) => (tags && tags.length ? tags.map((t) => `#${t}`).join(' ') : '(없음)');

function buildTxt(diaries, { now = new Date() } = {}) {
  const rule = '='.repeat(48);
  const thin = '-'.repeat(48);
  const lines = ['RETRO PERSONAL DESKTOP — DIARY EXPORT', `내보낸 날짜: ${formatStamp(now.toISOString())} · 일기 ${diaries.length}편`, rule];
  for (const d of diaries) {
    lines.push(
      '',
      `제목: ${d.title}`,
      `날짜: ${formatKoreanDate(d.entryDate)}`,
      `기분: ${moodText(d.mood)}`,
      `태그: ${tagText(d.tags)}`,
      `작성: ${formatStamp(d.createdAt)} · 수정: ${formatStamp(d.updatedAt)}`,
      thin,
      d.content || '',
      '',
      rule
    );
  }
  return lines.join('\n').replace(/\r?\n/g, CRLF) + CRLF;
}

async function writeTxt(filePath, text) {
  await fs.writeFile(filePath, `﻿${text}`, 'utf8');
}

function sanitizeFileName(name, fallback = 'diary') {
  let s = String(name)
    .replace(/[\\/:*?"<>|\u0000-\u001f]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[. ]+$/g, '')
    .replace(/ /g, '_');
  if (s.length > 40) s = s.slice(0, 40).replace(/[._]+$/g, '');
  if (!s) return fallback;
  if (RESERVED.test(s)) s = `_${s}`;
  return s;
}

function compactDate(now) {
  const p = (n) => String(n).padStart(2, '0');
  return `${now.getFullYear()}${p(now.getMonth() + 1)}${p(now.getDate())}`;
}

function defaultExportName({ scope, format, diaries, now = new Date() }) {
  const ext = format === 'pdf' ? 'pdf' : 'txt';
  if (scope === 'single' && diaries.length === 1) {
    const d = diaries[0];
    return `diary_${d.entryDate}_${sanitizeFileName(d.title)}.${ext}`;
  }
  if (scope === 'all') return `diary_all_${compactDate(now)}.${ext}`;
  return `diary_selected_${diaries.length}편_${compactDate(now)}.${ext}`;
}

const escapeHtml = (s) =>
  String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

/** Pixel grid -> SVG, merging horizontal runs so the PDF stays small. */
function moodSvg(mood, size = 30) {
  const grid = moods.sprites[mood] || moods.sprites.NORMAL;
  const palette = { K: '#111111', W: '#FFFFFF', B: '#1111FF' };
  const rects = [];
  grid.forEach((row, y) => {
    let x = 0;
    while (x < row.length) {
      const ch = row[x];
      let end = x;
      while (end < row.length && row[end] === ch) end++;
      if (palette[ch]) rects.push(`<rect x="${x}" y="${y}" width="${end - x}" height="1" fill="${palette[ch]}"/>`);
      x = end;
    }
  });
  return `<svg class="mood" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 12 12" width="${size}" height="${size}" shape-rendering="crispEdges">${rects.join('')}</svg>`;
}

const FONT_FILES = [
  ['Galmuri11', 'Galmuri11.woff2', 400],
  ['Galmuri11', 'Galmuri11-Bold.woff2', 700],
  ['GalmuriMono11', 'GalmuriMono11.woff2', 400],
  ['Pretendard', 'Pretendard-Regular.woff2', 400],
  ['Pretendard', 'Pretendard-SemiBold.woff2', 600],
];

function fontDir() {
  return path.join(__dirname, '..', '..', 'assets', 'fonts');
}

/** @font-face rules with the font files inlined, so the print window needs no file access. */
function loadFontCss(dir = fontDir()) {
  return FONT_FILES.filter(([, file]) => fsSync.existsSync(path.join(dir, file)))
    .map(([family, file, weight]) => {
      const data = fsSync.readFileSync(path.join(dir, file)).toString('base64');
      return `@font-face{font-family:'${family}';font-weight:${weight};font-style:normal;src:url(data:font/woff2;base64,${data}) format('woff2');}`;
    })
    .join('\n');
}

function buildPdfHtml(diaries, { fontCss = '', now = new Date() } = {}) {
  const entries = diaries
    .map((d, i) => {
      const tags = (d.tags || []).map((t) => `<span class="tag">#${escapeHtml(t)}</span>`).join('');
      return `
<section class="entry">
  <div class="band"><span>RETRO PERSONAL DESKTOP · DIARY</span><span>No.${String(i + 1).padStart(3, '0')}</span></div>
  <header>
    <div class="date">${escapeHtml(formatKoreanDate(d.entryDate))}</div>
    <h1>${escapeHtml(d.title)}</h1>
    <div class="meta">
      <span class="moodbox">${moodSvg(d.mood)}<span>${escapeHtml(moodText(d.mood))}</span></span>
      <span class="tags">${tags || '<span class="none">태그 없음</span>'}</span>
    </div>
  </header>
  <div class="body">${escapeHtml(d.content || '')}</div>
  <footer>작성 ${escapeHtml(formatStamp(d.createdAt))} · 수정 ${escapeHtml(formatStamp(d.updatedAt))}</footer>
</section>`;
    })
    .join('\n');

  return `<!DOCTYPE html>
<html lang="ko">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; font-src data:; img-src data:">
<title>Diary export ${escapeHtml(formatStamp(now.toISOString()))}</title>
<style>
${fontCss}
@page { size: A4; margin: 18mm 18mm 20mm; }
* { box-sizing: border-box; }
html, body { margin: 0; color: #111; background: #fff; }
body { font-family: 'Pretendard', 'Malgun Gothic', sans-serif; font-size: 10.5pt; line-height: 1.75;
  -webkit-print-color-adjust: exact; print-color-adjust: exact; }
.entry + .entry { break-before: page; }
.band { display: flex; justify-content: space-between; background: #1111FF; color: #fff; padding: 5px 10px;
  font-family: 'Galmuri11', monospace; font-size: 8pt; letter-spacing: .12em; }
header { border-bottom: 2px solid #111; padding: 16px 0 12px; margin-bottom: 16px; }
.date { font-family: 'GalmuriMono11', 'Galmuri11', monospace; font-size: 9pt; color: #1111FF; letter-spacing: .04em; }
h1 { font-family: 'Pretendard', sans-serif; font-weight: 600; font-size: 20pt; line-height: 1.3; margin: 6px 0 12px;
  word-break: keep-all; overflow-wrap: anywhere; }
.meta { display: flex; align-items: center; gap: 14px; flex-wrap: wrap; }
.moodbox { display: inline-flex; align-items: center; gap: 8px; font-family: 'Galmuri11', monospace; font-size: 9pt;
  border: 1.5px solid #111; padding: 3px 10px 3px 4px; }
.tags { display: inline-flex; flex-wrap: wrap; gap: 6px; }
.tag { font-family: 'Galmuri11', monospace; font-size: 8.5pt; border: 1px solid #1111FF; color: #1111FF; padding: 1px 7px; }
.none { font-size: 8.5pt; color: #777; }
.body { white-space: pre-wrap; word-break: keep-all; overflow-wrap: anywhere; min-height: 40mm; }
footer { margin-top: 20px; padding-top: 8px; border-top: 1px dashed #999; font-family: 'GalmuriMono11', monospace;
  font-size: 7.5pt; color: #666; }
</style>
</head>
<body>
${entries}
</body>
</html>`;
}

/**
 * Prints the HTML to a PDF file with an offscreen Chromium window.
 * Electron is required lazily so this module stays testable under plain Node.
 */
async function renderPdf(html, destPath) {
  const { BrowserWindow } = require('electron');
  const tmp = path.join(os.tmpdir(), `rpd-print-${process.pid}-${Date.now()}.html`);
  await fs.writeFile(tmp, html, 'utf8');
  const win = new BrowserWindow({
    show: false,
    webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false, javascript: true },
  });
  try {
    await win.loadFile(tmp);
    await Promise.race([
      win.webContents.executeJavaScript('document.fonts.ready.then(() => true)'),
      new Promise((r) => setTimeout(r, 4000)),
    ]);
    const pdf = await win.webContents.printToPDF({
      printBackground: true,
      preferCSSPageSize: true,
      displayHeaderFooter: true,
      headerTemplate: '<span></span>',
      footerTemplate:
        '<div style="width:100%;font-size:7px;color:#888;text-align:center;font-family:monospace;letter-spacing:1px;">' +
        'RETRO PERSONAL DESKTOP &middot; <span class="pageNumber"></span> / <span class="totalPages"></span></div>',
    });
    await fs.writeFile(destPath, pdf);
  } finally {
    if (!win.isDestroyed()) win.destroy();
    fs.rm(tmp, { force: true }).catch(() => {});
  }
}

module.exports = {
  buildTxt,
  writeTxt,
  sanitizeFileName,
  defaultExportName,
  buildPdfHtml,
  loadFontCss,
  renderPdf,
  moodSvg,
  formatKoreanDate,
};
