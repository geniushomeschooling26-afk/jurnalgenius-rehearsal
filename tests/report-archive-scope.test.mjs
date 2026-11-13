import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  archiveScopeKey,createArchiveSelectionGuard,
  assertScopedDraftArchive,assertScopedDraftArchives,
} from '../src/features/admin/reports/archiveSelectionGuard.js';
import {
  listReportDraftArchives,createReportDraftArchive,
} from '../server/api/_lib/studentReportDraftArchives.js';

const A='20000000-0000-4000-8000-000000000044';
const B='20000000-0000-4000-8000-000000000045';
const FILE='30000000-0000-4000-8000-000000000044';
const MONTH='2026-10';
const HASH='a'.repeat(64);
const oldEnv={...process.env};
const oldFetch=globalThis.fetch;
process.env.SUPABASE_URL='https://supabase.example.test';
process.env.SUPABASE_SECRET_KEY='synthetic-only-testing';
test.after(()=>{process.env=oldEnv;globalThis.fetch=oldFetch;});

function meta(studentId=A,month=MONTH){
  return {id:FILE,studentId,month,status:'draft',hash:HASH,createdAt:'2026-10-24T05:00:00Z'};
}
function dbMeta(studentId=A,month=MONTH){
  return {id:FILE,student_id:studentId,report_month:month+'-01',
    snapshot_hash:HASH,status:'draft',created_at:'2026-10-24T05:00:00Z'};
}
function fakeDb(archives,postResult=null){
  const calls=[];
  globalThis.fetch=async (path,options={})=>{
    const url=new URL(path);
    calls.push({path:url.pathname,search:url.searchParams,method:options.method||'GET'});
    let rows=[];
    if(url.pathname.endsWith('/student_report_draft_archives')){
      rows=options.method==='POST'?postResult:archives;
    }else if(url.pathname.endsWith('/students')){
      rows=[{id:A,name:'Siswa Sintetis',level:'SD',code:'STG',category:'SD',is_active:true}];
    }
    return {ok:true,status:200,json:async()=>rows};
  };
  return calls;
}

test('M-034 selection guard rejects late A response after A -> B -> A, even with ignored abort',()=>{
  const guard=createArchiveSelectionGuard();
  assert.equal(guard.select(A,MONTH),true);
  const oldA=guard.ticket();
  assert.equal(guard.select(A,MONTH),false);
  assert.equal(guard.current(oldA),true);
  assert.equal(guard.select(B,MONTH),true);
  assert.equal(guard.current(oldA),false);
  const selectionB=guard.ticket();
  assert.equal(guard.select(A,MONTH),true);
  assert.equal(guard.current(selectionB),false);
  assert.equal(guard.current(oldA),false);
  assert.equal(guard.current(guard.ticket()),true);
  assert.equal(archiveScopeKey(A,MONTH),A+'|'+MONTH);
});

test('M-034 guard separates same student in different reporting months',()=>{
  const guard=createArchiveSelectionGuard();
  guard.select(A,'2026-09');const old=guard.ticket();
  guard.select(A,MONTH);
  assert.equal(guard.current(old),false);
});
test('M-034 archive list fails closed for incorrect student, month, duplicate, malformed data',()=>{
  assert.deepEqual(assertScopedDraftArchives([meta()],A,MONTH),[meta()]);
  for(const archives of [
    [meta(B)], [meta(A,'2026-09')], [meta(),meta()],
    [{...meta(),status:'issued'}], [{...meta(),hash:'invalid'}],
    [{...meta(),id:'malformed'}], [{...meta(),createdAt:'invalid'}],
    [{...meta(),studentId:undefined}],
    null,{},Array.from({length:51},()=>meta()),
  ])assert.throws(()=>assertScopedDraftArchives(archives,A,MONTH));
  assert.throws(()=>assertScopedDraftArchive(meta(B),A,MONTH),
    error=>error.status===409&&error.code==='DRAFT_ARCHIVE_SCOPE_MISMATCH');
  assert.deepEqual(assertScopedDraftArchives([],A,MONTH),[]);
});

test('M-034 list backend preserves scope query and blocks rows from another student',async()=>{
  const calls=fakeDb([dbMeta()]);
  const result=await listReportDraftArchives(A,MONTH);
  assert.equal(result.length,1);
  assert.equal(result[0].studentId,A);
  assert.equal(result[0].month,MONTH);
  const list=calls.find(x=>x.path.endsWith('/student_report_draft_archives'));
  assert.equal(list.search.get('student_id'),'eq.'+A);
  assert.equal(list.search.get('report_month'),'eq.'+MONTH+'-01');
  for(const foreign of [[dbMeta(B)],[dbMeta(A,'2026-09')],[dbMeta(),dbMeta()]]){
    fakeDb(foreign);
    await assert.rejects(listReportDraftArchives(A,MONTH),
      error=>error.status===409&&['DRAFT_ARCHIVE_SCOPE_MISMATCH',
        'DRAFT_ARCHIVE_DUPLICATE'].includes(error.code));
  }
});
test('M-034 create response must reference the selected student/month and same snapshot checksum',async()=>{
  const rows=dbMeta();
  for(const bad of [
    {...rows,student_id:B},
    {...rows,report_month:'2026-09-01'},
    {...rows,snapshot_hash:'b'.repeat(64)},
    {...rows,status:'issued'},
  ]){
    fakeDb([], [bad]);
    await assert.rejects(createReportDraftArchive(A,MONTH),
      error=>error.status===409&&error.code==='DRAFT_ARCHIVE_SCOPE_MISMATCH');
  }
});
test('M-034 React panel guards list/create/download and clears state when scope changes',()=>{
  const file=readFileSync(new URL('../src/features/admin/reports/DraftArchivesPanel.jsx',import.meta.url),'utf8');
  assert.match(file,/useLayoutEffect\(\(\)=>\{/);
  assert.match(file,/return \(\)=>\{\s*createTask\.current\?\.abort\(\);createTask\.current=null;\s*downloadTask\.current\?\.abort\(\);downloadTask\.current=null;/,
    'unmount must abort pending snapshot creation and downloads');
  assert.match(file,/selectionRef\.current\.select\(studentId,month\)/);
  assert.match(file,/createTask\.current\?\.abort\(\)/);
  assert.match(file,/downloadTask\.current\?\.abort\(\)/);
  assert.match(file,/setItems\(\[\]\);setLoading\(false\);setBusy\(false\);setDownloading\(''\)/);
  assert.match(file,/assertScopedDraftArchives\(data\.archives,studentId,month\)/);
  assert.match(file,/assertScopedDraftArchive\(result\.archive,studentId,month\)/);
  assert.match(file,/assertScopedDraftArchive\(item,studentId,month\)/);
  assert.match(file,/const active=\(\)=>!ctrl\.signal\.aborted&&selectionRef\.current\.current\(ticket\)/);
});
