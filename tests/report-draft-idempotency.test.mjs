import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createReportDraftArchive, snapshotDigest } from '../server/api/_lib/studentReportDraftArchives.js';

const ID='20000000-0000-4000-8000-000000000084';
const FRESH='30000000-0000-4000-8000-000000000084';
const PRIOR={...process.env},originalFetch=globalThis.fetch;
process.env.SUPABASE_URL='https://supabase.example.test';
process.env.SUPABASE_SECRET_KEY='test-only-not-an-actual-secret';

test.after(()=>{process.env=PRIOR;globalThis.fetch=originalFetch;});

function reply(value,status=200){
  return {ok:status>=200&&status<300,status,json:async()=>value};
}
function fakeStore({errorMode='',tamper=false}={}){
  const archiveRows=[];
  let posts=0,lookups=0;
  const calls=[];
  let iteration=0;
  const state={material:'Pecahan fiktif'};
  globalThis.fetch=async (request,options={})=>{
    const url=new URL(request);
    const table=url.pathname.split('/').at(-1),method=options.method||'GET';
    calls.push({table,method,query:url.search});
    if(table==='students')return reply([{id:ID,code:'STG-084',name:'Siswa Fiktif',
      level:'SD',category:'SD',is_active:true}]);
    if(['student_academic_profiles','student_monthly_attitudes','counselor_reports'].includes(table))
      return reply([]);
    if(table==='journal_students'){
      const month=String(url.searchParams.get('journals.journal_date')||'');
      return reply([{id:'40000000-0000-4000-8000-000000000084',
        attendance:'Hadir',academic_note:'Belajar mandiri',
        journals:{id:'30000000-0000-4000-8000-000000000074',
          journal_date:'2026-10-12',material:state.material,
          teachers:{name:'Guru Sintetis'},subjects:{name:'Matematika'}}}]);
    }
    if(table==='student_report_draft_archives'&&method==='POST'){
      posts++;
      assert.equal(options.headers.Prefer,'resolution=ignore-duplicates,return=representation');
      assert.equal(url.searchParams.get('on_conflict'),'student_id,report_month,snapshot_hash');
      const body=JSON.parse(options.body);
      assert.equal(body.student_id,ID);
      const unique=body.student_id+'|'+body.report_month+'|'+body.snapshot_hash;
      const existing=archiveRows.find(row=>row._unique===unique);
      let inserted=null;
      if(!existing){
        inserted={
          id:iteration++? '30000000-0000-4000-8000-000000000085':FRESH,
          student_id:body.student_id,report_month:body.report_month,
          snapshot_hash:body.snapshot_hash,snapshot_data:body.snapshot_data,
          status:'draft',created_at:'2026-10-24T06:30:00Z',_unique:unique,
        };
        archiveRows.push(inserted);
      }
      if(errorMode==='throw'&&posts===1)throw new Error('CONNECTION_LOST_AFTER_COMMIT');
      if(errorMode==='server-503'&&posts===1)return reply({error:'SERVER_ERROR'},503);
      if(errorMode==='rejected'&&posts===1)return reply({error:'WRITE_DENIED'},403);
      return reply(inserted?[inserted]:[]);
    }
    if(table==='student_report_draft_archives'&&method==='GET'){
      lookups++;
      const result=archiveRows.filter(row=>
        row.student_id===''+url.searchParams.get('student_id')?.slice(3)&&
        row.report_month===''+url.searchParams.get('report_month')?.slice(3)&&
        row.snapshot_hash===''+url.searchParams.get('snapshot_hash')?.slice(3)
      ).map(row=>tamper?{...row,snapshot_data:{...row.snapshot_data,
        student:{...row.snapshot_data.student,name:'Data disusupi'}}}:row);
      return reply(result);
    }
    throw new Error('UNEXPECTED_FAKE_URL:'+table+'/'+method);
  };
  return {state,archiveRows,calls,get posts(){return posts;},get lookups(){return lookups;}};
}

test('M-035 same student/month/content reuses one original append-only archive',async()=>{
  const db=fakeStore();
  const first=await createReportDraftArchive(ID,'2026-10');
  const second=await createReportDraftArchive(ID,'2026-10');
  assert.equal(first.reused,false);
  assert.equal(second.reused,true);
  assert.equal(first.id,second.id);
  assert.equal(first.hash,second.hash);
  assert.equal(db.archiveRows.length,1);
  assert.equal(db.posts,2);
  assert.equal(db.lookups,1);
  assert.equal(db.archiveRows[0].snapshot_hash,snapshotDigest(db.archiveRows[0].snapshot_data));
});

test('M-035 parallel identical saves do not duplicate rows; exactly one new',async()=>{
  const db=fakeStore();
  const results=await Promise.all(Array.from({length:8},()=>createReportDraftArchive(ID,'2026-10')));
  assert.equal(db.archiveRows.length,1);
  assert.equal(results.filter(x=>x.reused===false).length,1);
  assert.equal(results.filter(x=>x.reused===true).length,7);
  assert.equal(new Set(results.map(x=>x.id)).size,1);
});

test('M-035 changed source creates a different immutable snapshot for same month',async()=>{
  const db=fakeStore();
  const a=await createReportDraftArchive(ID,'2026-10');
  db.state.material='Materi baru untuk perbandingan m035';
  const b=await createReportDraftArchive(ID,'2026-10');
  assert.equal(a.reused,false);assert.equal(b.reused,false);
  assert.notEqual(a.hash,b.hash);
  assert.notEqual(a.id,b.id);
  assert.equal(db.archiveRows.length,2);
  assert.equal(db.archiveRows[0].snapshot_data.activities[0].material,'Pecahan fiktif');
  assert.equal(db.archiveRows[1].snapshot_data.activities[0].material,'Materi baru untuk perbandingan m035');
});

test('M-035 lost success acknowledgement after commit is recovered by verified checksum',async()=>{
  for(const errorMode of ['throw','server-503']){
    const db=fakeStore({errorMode});
    const row=await createReportDraftArchive(ID,'2026-10');
    assert.equal(row.reused,true);
    assert.equal(row.id,FRESH);
    assert.equal(db.archiveRows.length,1);
    assert.equal(db.lookups,1);
  }
});

test('M-035 nontransient 403 is not disguised as recovered success',async()=>{
  fakeStore({errorMode:'rejected'});
  await assert.rejects(createReportDraftArchive(ID,'2026-10'),/DRAFT_ARCHIVE_CREATE_403/);
});

test('M-035 reused archive must verify full stored snapshot, not just client-provided hash',async()=>{
  const db=fakeStore({tamper:true});
  await createReportDraftArchive(ID,'2026-10');
  await assert.rejects(createReportDraftArchive(ID,'2026-10'),
    e=>e.code==='DRAFT_ARCHIVE_INTEGRITY_ERROR'&&e.status===409);
  assert.equal(db.archiveRows.length,1);
});

test('M-035 POST 201 new / 200 reused and explicit UI confirmation are present',()=>{
  const handler=readFileSync(
    new URL('../server/api/admin/report-draft-archives.js',import.meta.url),'utf8');
  const panel=readFileSync(
    new URL('../src/features/admin/reports/DraftArchivesPanel.jsx',import.meta.url),'utf8');
  assert.match(handler,/res\.status\(archive\.reused\?200:201\)/);
  assert.match(panel,/archive\.reused===true/);
  assert.match(panel,/Snapshot identik sudah ada/);
});
