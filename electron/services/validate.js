'use strict';
/** Input validation for everything that crosses the IPC boundary. */
const { AppError, ErrorCodes } = require('../errors');

function fail(message) {
  throw new AppError(ErrorCodes.VALIDATION, message);
}

function obj(value) {
  if (value === undefined || value === null) return {};
  if (typeof value !== 'object' || Array.isArray(value)) fail('잘못된 요청입니다.');
  return value;
}

function text(value, { label = '값', max = 10000, required = false, fallback = '', trim = true } = {}) {
  if (value === undefined || value === null) value = '';
  if (typeof value !== 'string') fail(`${label} 형식이 올바르지 않습니다.`);
  const v = trim ? value.trim() : value;
  if (!v) {
    if (required) fail(`${label}을(를) 입력해 주세요.`);
    return fallback;
  }
  if (v.length > max) fail(`${label}은(는) ${max.toLocaleString('ko-KR')}자 이하로 입력해 주세요.`);
  return v;
}

function id(value) {
  const n = Number(value);
  if (!Number.isInteger(n) || n <= 0) fail('잘못된 항목 번호입니다.');
  return n;
}

function bool(value) {
  return value === true || value === 1 || value === '1' || value === 'true';
}

function oneOf(value, allowed, { label = '값', fallback } = {}) {
  if ((value === undefined || value === null || value === '') && fallback !== undefined) return fallback;
  if (!allowed.includes(value)) fail(`${label}이(가) 올바르지 않습니다.`);
  return value;
}

const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
function isValidDate(value) {
  const m = DATE_RE.exec(value);
  if (!m) return false;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return d.getFullYear() === Number(m[1]) && d.getMonth() === Number(m[2]) - 1 && d.getDate() === Number(m[3]);
}

function date(value, { label = '날짜', nullable = false } = {}) {
  if (value === undefined || value === null || value === '') {
    if (nullable) return null;
    fail(`${label}을(를) 선택해 주세요.`);
  }
  if (typeof value !== 'string' || !isValidDate(value)) fail(`${label} 형식이 올바르지 않습니다. (YYYY-MM-DD)`);
  return value;
}

const MONTH_RE = /^\d{4}-(0[1-9]|1[0-2])$/;
function month(value, { nullable = true } = {}) {
  if (value === undefined || value === null || value === '') {
    if (nullable) return null;
    fail('월을 선택해 주세요.');
  }
  if (typeof value !== 'string' || !MONTH_RE.test(value)) fail('월 형식이 올바르지 않습니다. (YYYY-MM)');
  return value;
}

function password(value, { label = '비밀번호' } = {}) {
  if (typeof value !== 'string') fail(`${label}를 입력해 주세요.`);
  if (value.length < 4 || value.length > 64) fail(`${label}는 4자 이상 64자 이하로 입력해 주세요.`);
  return value;
}

/** Escapes LIKE wildcards so user input is matched literally (use with ESCAPE '\\'). */
function likePattern(query) {
  return `%${String(query).replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
}

function nowIso() {
  return new Date().toISOString();
}

function localDate(d = new Date()) {
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

module.exports = { fail, obj, text, id, bool, oneOf, date, month, password, likePattern, nowIso, localDate, isValidDate };
