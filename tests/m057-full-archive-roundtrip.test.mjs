import test from 'node:test';
import assert from 'node:assert/strict';
import {createReportDraftArchive,snapshotDigest}
  from '../server/api/_lib/studentReportDraftArchives.js';
import {buildDraftXlsx} from '../server/api/_lib/reportDraftXlsx.js';
import {buildDraftPdf} from '../server/api/_lib/reportDraftPdf.js';
import {extractPdfUnicodeText} from './pdf-text-extract.mjs';

const ID='20000000-0000-4000-8000-000000000071';
const MONTH='2026-03',ARCHIVE='49000000-0000-4000-8000-000000000057';
const originalEnv={...process.env},originalFetch=globalThis.fetch;
process.env.SUPABASE_URL='https://m057-ci-fake-db.example.test';
process.env.SUPABASE_SECRET_KEY='m057-ci-test-not-a-real-secret';
test.after(()=>{process.env=originalEnv;globalThis.fetch=originalFetch;});
const response=(data,status=200)=>({
  ok:status>=200&&status<300,status,json:async()=>data,
});
function fakeStore(mutate){
  let reads=0,posts=0,archived=null;
  const calls=[];
  const old={
    student:{name:'M057 SISWA LAMA',is_active:true},
    profile:{version:1,guardian_name:'M057 WALI LAMA',class_name:'5',
      nis:'FIKTIF',program:'Reguler',birth_place:'Bekasi',
      birth_date:'2013-03-09',guardian_phone:'000000000',
      guardian_address:'Jl. Fiktif',registered_on:'2026-02-01'},
    attitudes:{version:1,kerajinan:'A',kesopanan:'B',kedisiplinan:'B',
      tanggung_jawab:'A',toleransi:'A',komunikasi:'B'},
    journals:[{id:'40000000-0000-4000-8000-000000000071',
      student_id:ID,attendance:'Hadir',academic_note:'M057 CATATAN LAMA',
      attitude_note:'Sopan',attendance_note:'',score:90,
      journals:{id:'30000000-0000-4000-8000-000000000071',
        journal_date:'2026-03-10',material:'M057 MATERI LAMA',
        teachers:{name:'Guru Fiktif'},subjects:{name:'Matematika'}}}],
  };
  let current=structuredClone(old);
  globalThis.fetch=async(url,opts={})=>{
    const u=new URL(url),table=u.pathname.split('/').at(-1),method=opts.method||'GET';
    calls.push({table,method});
    if(table==='students'){
      reads++;
      if(reads===4)current=mutate?mutate(structuredClone(old)):structuredClone(old);
      return response([{id:ID,code:'M057',name:current.student.name,
        level:'SD',category:'SD',is_active:current.student.is_active}]);
    }
    if(table==='student_academic_profiles')
      return response([{student_id:ID,...current.profile}]);
    if(table==='student_monthly_attitudes')
      return response([{student_id:ID,report_month:MONTH+'-01',...current.attitudes}]);
    if(table==='counselor_reports')return response([]);
    if(table==='journal_students')return response(current.journals);
    if(table==='student_report_draft_archives'&&method==='POST'){
      posts++;
      const body=JSON.parse(opts.body);
      archived=body.snapshot_data;
      return response([{id:ARCHIVE,student_id:ID,report_month:MONTH+'-01',
        status:'draft',snapshot_hash:body.snapshot_hash,
        created_at:'2026-10-27T00:00:00Z'}],201);
    }
    throw Error('M057_UNEXPECTED_DB_CALL:'+table+':'+method);
  };
  return {get reads(){return reads;},get posts(){return posts;},
    get archived(){return archived;},calls};
}
test('M-057 true archive flow rereads all sources and exports exactly the stored snapshot',async()=>{
  const db=fakeStore();
  const archive=await createReportDraftArchive(ID,MONTH);
  assert.equal(archive.reused,false);
  assert.equal(db.reads,6);
  assert.equal(db.posts,1);
  assert.equal(archive.hash,snapshotDigest(db.archived));
  assert.equal(db.archived.activities[0].material,'M057 MATERI LAMA');
  const xlsx=buildDraftXlsx(db.archived).toString('utf8');
  const pdf=extractPdfUnicodeText(buildDraftPdf(db.archived));
  for(const marker of ['M057 MATERI LAMA','M057 WALI LAMA']){
    assert.ok(xlsx.includes(marker),'Excel missing '+marker);
    assert.ok(pdf.includes(marker),'PDF missing '+marker);
  }
  assert.ok(pdf.includes('DRAF INTERNAL'));
  assert.ok(xlsx.includes('DRAF INTERNAL'));
  assert.equal(db.calls.filter(c=>c.table==='counselor_reports').length,3);
});
test('M-057 a real archive attempt is rejected before POST if any source changes between reads',async()=>{
  const variants=[
    ['biodata',s=>{s.student.name='M057 NAMA BERUBAH';return s;}],
    ['profil',s=>{s.profile.guardian_name='M057 WALI BARU';return s;}],
    ['grade',s=>{s.attitudes.kerajinan='D';return s;}],
    ['academic note',s=>{s.journals[0].academic_note='M057 NOTA BARU';return s;}],
    ['material',s=>{s.journals[0].journals.material='M057 MATERI BARU';return s;}],
    ['attendance',s=>{s.journals[0].attendance='Sakit';return s;}],
    ['journal deletion',s=>{s.journals=[];return s;}],
    ['new journal',s=>{s.journals.push({...structuredClone(s.journals[0]),
      id:'40000000-0000-4000-8000-000000000072',
      journals:{...s.journals[0].journals,id:'30000000-0000-4000-8000-000000000072',
        journal_date:'2026-03-12'}});return s;}],
  ];
  for(const [scenario,mutate] of variants){
    const db=fakeStore(mutate);
    await assert.rejects(createReportDraftArchive(ID,MONTH),
      e=>e.code==='REPORT_SOURCE_CHANGED'&&e.status===409,scenario);
    assert.equal(db.reads,6,scenario+' must reread the full source');
    assert.equal(db.posts,0,scenario+' must not write a stale archive');
  }
});
