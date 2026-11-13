import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { snapshotDigest } from '../server/api/_lib/studentReportDraftArchives.js';

// Real PostgREST + disposable PostgreSQL service in GitHub Actions ONLY.
// No request can target a Vercel or Supabase staging/production host.
const base=String(process.env.JG_POSTGREST_TEST_BASE||'');
const secret=String(process.env.JG_POSTGREST_TEST_JWT_SECRET||'');
if(!/^http:\/\/127\.0\.0\.1:\d+$/.test(base)||secret.length<32)
  throw new Error('M035_IDEMPOTENCY_TEST_REQUIRES_LOCAL_POSTGREST');
const STUDENT='20000000-0000-4000-8000-000000000071';
const b64=data=>Buffer.from(JSON.stringify(data)).toString('base64url');
const now=Math.floor(Date.now()/1000);
const signing=b64({alg:'HS256',typ:'JWT'})+'.'+b64({role:'service_role',iat:now,exp:now+1800});
const token=signing+'.'+crypto.createHmac('sha256',secret).update(signing).digest('base64url');
const headers={Authorization:'Bearer '+token,Accept:'application/json'};
const select='id,student_id,report_month,snapshot_hash,status,created_at,snapshot_data';

function snapshot(material){
  return {
    reportType:'internal_preview',finalized:false,issuable:false,
    student:{id:STUDENT,name:'Siswa Uji M035'},
    month:'2026-10',activityTruncated:false,
    activities:[{date:'2026-10-12',material,teacher:'Guru Fiktif'}],
    journalEntryCounts:{Hadir:1,Izin:0,Sakit:0,Alpa:0},
    missing:[],warnings:['DRAF saja'],
  };
}
async function postDraft(s){
  const hash=snapshotDigest(s);
  const url=base+'/student_report_draft_archives?on_conflict=student_id,report_month,snapshot_hash&select='+encodeURIComponent(select);
  const response=await fetch(url,{
    method:'POST',redirect:'manual',
    headers:{...headers,'Content-Type':'application/json',
      Prefer:'resolution=ignore-duplicates,return=representation'},
    body:JSON.stringify({student_id:STUDENT,report_month:'2026-10-01',
      snapshot_hash:hash,snapshot_data:s,status:'draft'}),
  });
  const result=await response.json().catch(()=>null);
  assert.ok(response.ok,JSON.stringify({status:response.status,result}));
  assert.ok(Array.isArray(result),JSON.stringify(result));
  return {result,hash};
}
async function getDrafts(){
  const query=new URLSearchParams({
    student_id:'eq.'+STUDENT,report_month:'eq.2026-10-01',
    select,order:'created_at.asc',limit:'50',
  });
  const response=await fetch(base+'/student_report_draft_archives?'+query,{
    method:'GET',headers,redirect:'manual',
  });
  const body=await response.json();
  assert.equal(response.status,200,JSON.stringify(body));
  assert.ok(Array.isArray(body));
  return body;
}

test('M-035 real PostgREST ON CONFLICT IGNORE is atomic under 8 parallel saves',async()=>{
  const source=snapshot('M035_PECahan_FIKTIF');
  const attempts=await Promise.all(Array.from({length:8},()=>postDraft(source)));
  assert.equal(attempts.reduce((sum,r)=>sum+r.result.length,0),1,
    'Exactly one INSERT must return a new row');
  const saved=await getDrafts();
  assert.equal(saved.length,1,'Exactly one immutable row after 8 concurrent POSTs');
  assert.equal(saved[0].snapshot_hash,snapshotDigest(source));
  assert.deepEqual(saved[0].snapshot_data,source);
  assert.equal(saved[0].status,'draft');
  const retry=await postDraft(source);
  assert.deepEqual(retry.result,[],'identical retry should not replace/update existing snapshot');
  assert.equal((await getDrafts()).length,1);
});

test('M-035 real PostgREST permits new snapshot version but preserves original',async()=>{
  const source=snapshot('M035_MATERI_BARU');
  const inserted=await postDraft(source);
  assert.equal(inserted.result.length,1);
  const all=await getDrafts();
  assert.equal(all.length,2);
  assert.equal(new Set(all.map(row=>row.snapshot_hash)).size,2);
  assert.ok(all.some(row=>row.snapshot_data.activities[0].material==='M035_PECahan_FIKTIF'));
  assert.ok(all.some(row=>row.snapshot_data.activities[0].material==='M035_MATERI_BARU'));
});
