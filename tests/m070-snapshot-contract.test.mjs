// M-070: read-only Node tests; no network, database, or third-party packages.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const normalizeLines = text => text.replace(/\r\n?/g, '\n');
const read = path => normalizeLines(readFileSync(new URL(path, import.meta.url), 'utf8'));
const fixture = read('./fixtures/m058-multisource-atomic-snapshot.sql');
const smoke = read('./m058-atomic-snapshot-smoke.sql');
const preview = read('../server/api/_lib/studentMonthlyPreview.js');
const academic = read('../server/api/_lib/adminAcademicData.js');

// Extract top-level object keys without confusing nested objects or arrays
// with sibling fields. This is a conservative source-contract test, not a JS parser.
function objectKeys(source, opening) {
  assert.equal(source[opening], '{', 'Expected object literal opening');
  const parts = [];
  const nesting = [];
  let quote = '', escaped = false, comment = '', partStart = opening + 1;
  for (let i = opening; i < source.length; i++) {
    const c = source[i], next = source[i + 1];
    if (comment === 'line') {
      if (c === '\n') comment = '';
      continue;
    }
    if (comment === 'block') {
      if (c === '*' && next === '/') { comment = ''; i++; }
      continue;
    }
    if (quote) {
      if (escaped) escaped = false;
      else if (c === '\\') escaped = true;
      else if (c === quote) quote = '';
      continue;
    }
    if (c === '/' && next === '/') { comment = 'line'; i++; continue; }
    if (c === '/' && next === '*') { comment = 'block'; i++; continue; }
    if (c === "'" || c === '"' || c.charCodeAt(0) === 96) { quote = c; continue; }
    if ('{[('.includes(c)) { nesting.push(c); continue; }
    if ('}])'.includes(c)) {
      const openingChar = nesting.pop();
      assert.equal(openingChar, { '}': '{', ']': '[', ')': '(' }[c],
        'Unbalanced source object literal');
      if (nesting.length === 0) {
        parts.push(source.slice(partStart, i));
        const keys = parts.map(x => x.trim()).filter(Boolean).map(x => {
          const key = /^([A-Za-z_$][\w$]*)\s*(?::|$)/.exec(x)?.[1];
          assert.ok(key, 'Unexpected object field: ' + x.slice(0, 60));
          return key;
        });
        assert.equal(new Set(keys).size, keys.length, 'Duplicate object fields');
        return keys;
      }
      continue;
    }
    if (c === ',' && nesting.length === 1) {
      parts.push(source.slice(partStart, i));
      partStart = i + 1;
    }
  }
  assert.fail('Unterminated source object literal');
}
function keysAfter(source, anchor) {
  const anchorAt = source.indexOf(anchor);
  assert.ok(anchorAt >= 0, 'Missing source anchor: ' + anchor);
  const needsReturn = /^(?:async )?function /.test(anchor);
  const found = needsReturn ? source.indexOf('return {', anchorAt) : anchorAt;
  const opening = source.indexOf('{', found);
  assert.ok(opening >= 0, 'Missing object after ' + anchor);
  return objectKeys(source, opening);
}
function allowedSqlKeys(anchor) {
  const at = fixture.indexOf(anchor);
  assert.ok(at >= 0, 'Missing SQL allowlist: ' + anchor);
  const open = fixture.indexOf('array[', at);
  const close = fixture.indexOf(']::text[]', open);
  assert.ok(open >= at && close > open && close - open < 1500,
    'SQL allowlist syntax was changed: ' + anchor);
  return [...fixture.slice(open + 6, close).matchAll(/'([^']+)'/g)]
    .map(m => m[1]);
}
function sameKeys(actual, expected, label) {
  assert.deepEqual([...actual].sort(), [...expected].sort(), label);
}

test('M-071 Windows CRLF and older CR line endings normalize to LF', () => {
  assert.equal(normalizeLines('first\r\nsecond\rthird'), 'first\nsecond\nthird');
});

test('M-070 root preview fields match the M-065 SQL allowlist', () => {
  sameKeys(
    keysAfter(preview, "return {\n    reportType:'internal_preview'"),
    allowedSqlKeys('if (p_snapshot - array['), 'root snapshot');
});

test('M-070 academic DTO and counselor fields match SQL allowlists', () => {
  sameKeys(keysAfter(academic, 'function profileDto'),
    allowedSqlKeys("(p_snapshot->'profile') - array["), 'academic profile');
  sameKeys(keysAfter(academic, 'function attitudeDto'),
    allowedSqlKeys("(p_snapshot->'attitudes') - array["), 'monthly attitudes');
  sameKeys(keysAfter(preview, 'async function getSubmittedCounselor'),
    allowedSqlKeys("(p_snapshot->'counselor') - array["), 'submitted counselor');
});

test('M-070 student fields match exact SQL source comparison', () => {
  const at = fixture.indexOf("if p_snapshot->'student' IS DISTINCT FROM jsonb_build_object(");
  const end = fixture.indexOf("then return jsonb_build_object('success',false,'code','STUDENT_CHANGED')", at);
  assert.ok(at >= 0 && end > at, 'Student SQL comparison changed');
  const sqlStudentKeys = [...fixture.slice(at, end).matchAll(/'([^']+)'\s*,/g)]
    .map(m => m[1]);
  sameKeys(keysAfter(preview, 'student:{id:student.id'),
    sqlStudentKeys, 'student data');
});

test('M-070 metadata boundaries and rejection smoke exist before the source lock', () => {
  const guard = fixture.indexOf('M-065: shape-only restrictions');
  const lock = fixture.indexOf('lock table public.students');
  assert.ok(guard > 0 && lock > guard, 'M-065 validation must precede source lock');
  for (const field of ['missing', 'warnings']) {
    assert.ok(fixture.includes("jsonb_array_length(p_snapshot->'" + field + "') > 64"),
      '64 item bound missing: ' + field);
    assert.ok(fixture.includes("jsonb_array_elements(p_snapshot->'" + field + "')"),
      'element type check missing: ' + field);
  }
  for (const name of ['m', 'w']) {
    assert.ok(fixture.includes("length(" + name + ".value #>> '{}') > 500"),
      '500 character bound missing: ' + name);
  }
  for (const failure of [
    'M065_UNKNOWN_ROOT_METADATA_ACCEPTED',
    'M065_EXTRA_NESTED_KEY_ACCEPTED',
    'M065_NON_STRING_WARNING_ACCEPTED',
    'M065_NON_STRING_MISSING_ACCEPTED',
    'M065_OVERSIZED_WARNING_ACCEPTED',
    'M065_TOO_MANY_MISSING_ACCEPTED',
  ]) assert.ok(smoke.includes(failure), 'Missing regression: ' + failure);
  assert.match(smoke.trimEnd(), /\brollback\s*;\s*$/i);
});

test('M-070 experimental archive RPC is absent from live archive handlers', () => {
  for (const path of [
    '../server/api/_lib/studentReportDraftArchives.js',
    '../server/api/admin/report-draft-archives.js',
    '../server/api/admin/report-draft-archives/[id].js',
    '../server/api/admin/report-draft-archives/[id]/export.js',
  ]) assert.doesNotMatch(read(path), /m058_multisource_archive_candidate/,
    'CI prototype must not be wired into a live route: ' + path);
});
