import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  DRAFT_HISTORY_PAGE_SIZE,buildDraftHistoryQuery,formatDraftHistoryPage,
} from '../server/api/_lib/studentReportDraftArchives.js';
import {appendArchiveHistoryPage} from '../src/features/admin/reports/archiveSelectionGuard.js';

const A='20000000-0000-4000-8000-000000000094';
const B='20000000-0000-4000-8000-000000000095',MONTH='2026-10';
const TIME='2026-10-24T06:12:18.123456+00:00';
const ident=n=>'30000000-0000-4000-8000-'+n.toString(16).padStart(12,'0');
const rows=Array.from({length:43},(_,i)=>({
  id:ident(1000-i),student_id:A,report_month:'2026-10-01',
  snapshot_hash:i.toString(16).padStart(64,'0'),status:'draft',
  created_at:TIME,
}));
test('M-036 page with >40 tied timestamps uses ID stable tie breaker, no duplicates',()=>{
  assert.equal(DRAFT_HISTORY_PAGE_SIZE,20);
  const first=formatDraftHistoryPage(rows.slice(0,21),A,MONTH);
  assert.equal(first.archives.length,20);
  assert.equal(first.hasMore,true);
  assert.ok(first.nextCursor);
  const params=new URL(buildDraftHistoryQuery(A,MONTH,first.nextCursor),'https://app.local/').searchParams;
  assert.equal(params.get('order'),'created_at.desc,id.desc');
  assert.equal(params.get('limit'),'21');
  assert.equal(params.get('student_id'),'eq.'+A);
  assert.equal(params.get('report_month'),'eq.2026-10-01');
  assert.ok(params.get('or').includes('id.lt.'+rows[19].id));
  assert.ok(params.get('or').includes(TIME));
  const second=formatDraftHistoryPage(rows.slice(20,41),A,MONTH);
  const third=formatDraftHistoryPage(rows.slice(40),A,MONTH);
  assert.equal(second.hasMore,true);
  assert.equal(third.hasMore,false);
  assert.equal(third.nextCursor,null);
  const result=appendArchiveHistoryPage(
    appendArchiveHistoryPage(first.archives,second.archives,A,MONTH),
    third.archives,A,MONTH);
  assert.equal(result.length,43);
  assert.equal(new Set(result.map(x=>x.id)).size,43);
  assert.deepEqual(result.map(x=>x.id),rows.map(x=>x.id));
});
test('M-036 cursor cannot be reused for another student/month or malformed',()=>{
  const first=formatDraftHistoryPage(rows.slice(0,21),A,MONTH);
  for(const [student,month] of [[B,MONTH],[A,'2026-09']])
    assert.throws(()=>buildDraftHistoryQuery(student,month,first.nextCursor),
      x=>x.code==='DRAFT_HISTORY_CURSOR_INVALID'&&x.status===422);
  for(const cursor of ['../',Buffer.from('{}').toString('base64url'),'A'.repeat(600)])
    assert.throws(()=>buildDraftHistoryQuery(A,MONTH,cursor),
      x=>x.code==='DRAFT_HISTORY_CURSOR_INVALID');
});
test('M-036 malformed, unsorted and duplicate DB rows are rejected',()=>{
  for(const input of [
    rows.slice(0,21).reverse(),
    [rows[0],rows[0]],
    [{...rows[0],student_id:B}],
    [{...rows[0],snapshot_hash:'bad'}],
    Array.from({length:22},()=>rows[0]),
  ])assert.throws(()=>formatDraftHistoryPage(input,A,MONTH));
});
test('M-036 UI cannot append overlapping or wrong-student pages',()=>{
  const first=formatDraftHistoryPage(rows.slice(0,21),A,MONTH);
  const second=formatDraftHistoryPage(rows.slice(20,41),A,MONTH);
  assert.throws(()=>appendArchiveHistoryPage(first.archives,
    [first.archives[0]],A,MONTH));
  assert.throws(()=>appendArchiveHistoryPage(first.archives,
    [{...second.archives[0],studentId:B}],A,MONTH));
  assert.throws(()=>appendArchiveHistoryPage(first.archives,
    [{...second.archives[0],hash:first.archives[0].hash}],A,MONTH));
});
test('M-036 admin UI exposes load older control and resets after saving a snapshot',()=>{
  const panel=readFileSync(new URL('../src/features/admin/reports/DraftArchivesPanel.jsx',import.meta.url),'utf8');
  const route=readFileSync(new URL('../server/api/admin/report-draft-archives.js',import.meta.url),'utf8');
  assert.match(route,/listReportDraftArchivePage/);
  assert.ok(route.includes('...page'), 'API must expose pagination metadata');
  assert.match(panel,/Muat Arsip Sebelumnya/);
  assert.match(panel,/function loadOlderArchives/);
  assert.match(panel,/appendArchiveHistoryPage\(items,page,studentId,month\)/);
  assert.match(panel,/setReload\(value=>value\+1\)/);
  assert.match(panel,/historyTask\.current\?\.abort\(\)/);
});

test('M-037 preserves ordering of two records within the same millisecond',()=>{
  const a={...rows[0],created_at:'2026-10-24T06:12:18.123456+00:00',id:ident(100)};
  const b={...rows[1],created_at:'2026-10-24T06:12:18.123455+00:00',id:ident(999)};
  const good=formatDraftHistoryPage([a,b],A,MONTH);
  assert.deepEqual(good.archives.map(x=>x.id),[a.id,b.id]);
  assert.throws(()=>formatDraftHistoryPage([b,a],A,MONTH),
    e=>e.code==='DRAFT_ARCHIVE_ORDER_INVALID');
});
test('M-037 compares timezone-offset timestamps at microsecond precision',()=>{
  const later={...rows[0],created_at:'2026-10-24T13:12:18.123456+07:00',id:ident(100)};
  const earlier={...rows[1],created_at:'2026-10-24T06:12:18.123455Z',id:ident(999)};
  assert.equal(formatDraftHistoryPage([later,earlier],A,MONTH).archives.length,2);
  assert.throws(()=>formatDraftHistoryPage([earlier,later],A,MONTH),
    e=>e.code==='DRAFT_ARCHIVE_ORDER_INVALID');
});
