import test from 'node:test';
import assert from 'node:assert/strict';
import { createAdminSessionToken } from '../server/api/_lib/adminSession.js';
import { createAcademicToken } from '../server/api/_lib/academicAuth.js';
import { snapshotDigest } from '../server/api/_lib/studentReportDraftArchives.js';
import exportHandler from '../server/api/admin/report-draft-archives/[id]/export.js';
import archivesHandler from '../server/api/admin/report-draft-archives.js';

const ID='30000000-0000-4000-8000-000000000044';
const STUDENT='20000000-0000-4000-8000-000000000044';
const old={...process.env}, priorFetch=globalThis.fetch;
process.env.ADMIN_SESSION_SECRET='archive-unit-admin-secret-0123456789abcdefgh';
process.env.ACADEMIC_ADMIN_SESSION_SECRET='archive-unit-academic-secret-0123456789abcdefgh';
process.env.SUPABASE_URL='https://supabase.example.test';
process.env.SUPABASE_SECRET_KEY='unit-test';
test.after(()=>{process.env=old;globalThis.fetch=priorFetch;});
function sample(){
  return {
    reportType:'internal_preview',finalized:false,issuable:false,month:'2026-10',
    student:{id:STUDENT,name:'Siswa Contoh',code:'SD44',level:'SD'},
    profile:{nis:'NIS-44'},attitudes:{},counselor:null,
    activities:[],activityTruncated:false,journalEntryCounts:{Hadir:0,Izin:0,Sakit:0,Alpa:0},
    missing:[],warnings:['Draf'],
  };
}
function request(isAcademic,format='xlsx'){
  const admin=createAdminSessionToken();
  return {method:'GET',query:{id:ID,format,studentId:STUDENT,month:'2026-10'},
    headers:{host:'localhost','x-forwarded-proto':'https',
      cookie:'jg_admin_session='+admin+
        (isAcademic?'; jg_academic_session='+createAcademicToken(Date.now(),admin):''),
    },
  };
}
function response(){
  const headers=new Map();
  return {statusCode:200,payload:null,
    setHeader(k,v){headers.set(k.toLowerCase(),v);return this;},
    getHeader(k){return headers.get(k.toLowerCase());},
    status(v){this.statusCode=v;return this;},
    json(x){this.payload=x;return this;},
    send(x){this.payload=x;return this;},
  };
}
let calls=[];
function fakeDb(tamper=false){
  calls=[];
  const snapshot=sample();
  globalThis.fetch=async input=>{
    const u=new URL(input);calls.push(u.pathname);
    if(u.pathname.endsWith('/rpc/consume_api_rate_limit'))
      return {ok:true,status:200,json:async()=>({allowed:true,remaining:5})};
    if(u.pathname.endsWith('/student_report_draft_archives'))
      return {ok:true,status:200,json:async()=>[{
        id:ID,student_id:STUDENT,report_month:'2026-10-01',created_at:'2026-10-22T00:00:00Z',
        status:'draft',snapshot_data:snapshot,
        snapshot_hash:tamper?'f'.repeat(64):snapshotDigest(snapshot),
      }]};
    throw new Error('Unexpected DB call');
  };
}
test('general admin session alone cannot list or download draft data',async()=>{
  fakeDb();
  const list=response();await archivesHandler(request(false),list);
  const file=response();await exportHandler(request(false),file);
  assert.equal(list.statusCode,401);assert.equal(file.statusCode,401);
  assert.equal(calls.length,0);
});
test('academic role can download both draft formats from integrity-checked archive',async()=>{
  fakeDb();
  const excel=response();await exportHandler(request(true,'xlsx'),excel);
  assert.equal(excel.statusCode,200);
  assert.ok(Buffer.isBuffer(excel.payload));
  assert.equal(excel.payload.subarray(0,2).toString(),'PK');
  assert.equal(excel.getHeader('Content-Type'),'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  const pdf=response();await exportHandler(request(true,'pdf'),pdf);
  assert.equal(pdf.statusCode,200);
  assert.ok(pdf.payload.toString('latin1').startsWith('%PDF-1.4'));
  assert.match(pdf.getHeader('Content-Disposition'),/DRAF/);
});
test('snapshot with mismatched integrity checksum blocks export',async()=>{
  fakeDb(true);
  const r=response();await exportHandler(request(true),r);
  assert.equal(r.statusCode,409);
  assert.equal(r.payload?.error?.code,'DRAFT_ARCHIVE_INTEGRITY_ERROR');
  assert.match(r.payload?.message||'',/Integritas arsip/);
  assert.equal(Buffer.isBuffer(r.payload),false);
});
test('unknown download format rejected before private DB reads',async()=>{
  fakeDb();
  const r=response();await exportHandler(request(true,'txt'),r);
  assert.equal(r.statusCode,422);
  assert.equal(calls.length,0);
});


test('M-033 tampered archive never streams a pseudo-file and prevents browsers caching errors',async()=>{
  fakeDb(true);
  for(const format of ['pdf','xlsx']){
    const r=response();await exportHandler(request(true,format),r);
    assert.equal(r.statusCode,409);
    assert.equal(r.getHeader('Cache-Control'),'no-store, private');
    assert.equal(r.getHeader('X-Content-Type-Options'),'nosniff');
    assert.equal(r.getHeader('Content-Disposition'),undefined);
    assert.equal(r.getHeader('Content-Length'),undefined);
    assert.equal(Buffer.isBuffer(r.payload),false);
  }
});
