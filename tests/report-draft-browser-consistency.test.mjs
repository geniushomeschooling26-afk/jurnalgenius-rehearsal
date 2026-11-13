import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {
  createArchiveSelectionGuard,assertScopedDraftArchives,appendArchiveHistoryPage,
} from '../src/features/admin/reports/archiveSelectionGuard.js';
import {fetchDraftArchiveFile} from '../src/features/admin/reports/draftArchiveDownload.js';

const A='20000000-0000-4000-8000-000000000094';
const B='20000000-0000-4000-8000-000000000095';
const MONTH='2026-10';
const archiveId=n=>'30000000-0000-4000-8000-'+n.toString(16).padStart(12,'0');
const rows=Array.from({length:43},(_,i)=>({
  id:archiveId(1000-i),studentId:A,month:MONTH,status:'draft',
  hash:i.toString(16).padStart(64,'0'),
  // All 43 instants fall inside exactly the same millisecond.
  createdAt:'2026-10-24T06:12:18.'+String(123200-i)+'+00:00',
}));
const isOrderError=err=>err.status===409&&err.code==='DRAFT_ARCHIVE_ORDER_INVALID';

test('M-038 browser-side history guard safely joins 20/20/3 in microsecond order',()=>{
  const [first,second,third]=[rows.slice(0,20),rows.slice(20,40),rows.slice(40)];
  for(const page of [first,second,third])
    assert.equal(assertScopedDraftArchives(page,A,MONTH).length,page.length);
  const merged=appendArchiveHistoryPage(
    appendArchiveHistoryPage(first,second,A,MONTH),third,A,MONTH);
  assert.deepEqual(merged.map(x=>x.id),rows.map(x=>x.id));
  assert.equal(new Set(merged.map(x=>x.hash)).size,43);
});

test('M-038 rejects out-of-order rows and cross-page chronology errors',()=>{
  const inverted=[rows[1],rows[0]];
  assert.throws(()=>assertScopedDraftArchives(inverted,A,MONTH),isOrderError);
  assert.throws(()=>appendArchiveHistoryPage(rows.slice(0,20),
    [{...rows[20],createdAt:'2026-10-24T06:12:18.123250Z'}],A,MONTH),isOrderError);
  // Same time in WIB must compare equal to UTC; strictly older microseconds follow.
  const wib={...rows[20],createdAt:'2026-10-24T13:12:18.123180+07:00'};
  assert.deepEqual(appendArchiveHistoryPage(rows.slice(0,20),[wib],A,MONTH).at(-1),wib);
});

test('M-038 blocks forged scope, duplicate digest, and pages larger than 20',()=>{
  assert.throws(()=>assertScopedDraftArchives(rows.slice(0,21),A,MONTH),
    e=>e.code==='DRAFT_ARCHIVE_LIST_INVALID');
  assert.throws(()=>assertScopedDraftArchives([rows[0],{...rows[1],hash:rows[0].hash}],A,MONTH),
    e=>e.code==='DRAFT_ARCHIVE_DUPLICATE');
  for(const changed of [
    {...rows[20],studentId:B},
    {...rows[20],month:'2026-09'},
  ])assert.throws(()=>appendArchiveHistoryPage(rows.slice(0,20),[changed],A,MONTH),
    e=>e.code==='DRAFT_ARCHIVE_SCOPE_MISMATCH');
  assert.throws(()=>appendArchiveHistoryPage(rows.slice(0,20),[rows[19]],A,MONTH));
});

test('M-038 scope ticket invalidates late A response on A->B->A, including month change',()=>{
  const guard=createArchiveSelectionGuard();
  guard.select(A,MONTH);const oldA=guard.ticket();
  guard.select(B,MONTH);const oldB=guard.ticket();
  guard.select(A,MONTH);const newA=guard.ticket();
  assert.equal(guard.current(oldA),false);
  assert.equal(guard.current(oldB),false);
  assert.equal(guard.current(newA),true);
  guard.select(A,'2026-09');
  assert.equal(guard.current(newA),false);
});

test('M-038 cancelled late export fails before downloading even if fetch ignores abort',async()=>{
  const id=rows[0].id;
  const controller=new AbortController();
  let finish;
  const pending=fetchDraftArchiveFile({
    archiveId:id,month:MONTH,format:'pdf',signal:controller.signal,
    fetchImpl:()=>new Promise(resolve=>{finish=resolve;}),
  });
  controller.abort();
  finish(new Response(new Uint8Array([37,80,68,70,45,49]),{
    headers:{'Content-Type':'application/pdf'},
  }));
  await assert.rejects(pending,e=>e.name==='AbortError');
  let requests=0;
  await assert.rejects(fetchDraftArchiveFile({
    archiveId:id,month:MONTH,format:'xlsx',signal:controller.signal,
    fetchImpl:async()=>{requests++;return null;},
  }),e=>e.name==='AbortError');
  assert.equal(requests,0);
});

test('M-038 browser panel requires full next page and cancels list/create/download on selection',()=>{
  const ui=readFileSync(new URL('../src/features/admin/reports/DraftArchivesPanel.jsx',import.meta.url),'utf8');
  assert.equal((ui.match(/page.length!==20/g)||[]).length,2);
  assert.match(ui,/const active=\(\)=>!ctrl\.signal\.aborted\s*&&\s*selectionRef\.current\.current\(ticket\)/);
  assert.match(ui,/const active=\(\)=>!ctrl\.signal\.aborted&&selectionRef\.current\.current\(ticket\)/);
  for(const task of ['createTask','downloadTask','historyTask'])
    assert.match(ui,new RegExp(task+'\\.current\\?\\.abort\\(\\)'));
  assert.match(ui,/if\(!active\(\)\)return;\s*saveDraftArchiveFile\(file\)/);
});
