import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {
  snapshotDigest,buildDraftHistoryQuery,formatDraftHistoryPage,
} from '../server/api/_lib/studentReportDraftArchives.js';

// Integration test can only access ephemeral loopback PostgREST in CI.
const base=String(process.env.JG_POSTGREST_TEST_BASE||'');
const secret=String(process.env.JG_POSTGREST_TEST_JWT_SECRET||'');
if(!/^http:\/\/127\.0\.0\.1:\d+$/.test(base)||secret.length<32)
  throw new Error('M036_HISTORY_REQUIRES_LOCAL_POSTGREST');
const STUDENT='20000000-0000-4000-8000-000000000072';
const MONTH='2026-10';
const b64=payload=>Buffer.from(JSON.stringify(payload)).toString('base64url');
const timestamp=Math.floor(Date.now()/1000);
const signed=b64({alg:'HS256',typ:'JWT'})+'.'+b64({
  role:'service_role',iat:timestamp,exp:timestamp+1800,
});
const token=signed+'.'+crypto.createHmac('sha256',secret).update(signed).digest('base64url');
const headers={Authorization:'Bearer '+token,Accept:'application/json'};
function record(n){
  const source={
    reportType:'internal_preview',finalized:false,issuable:false,
    student:{id:STUDENT,name:'Siswa Fiktif M036'},month:MONTH,
    activityTruncated:false,activities:[{material:'M036-ENTRI-'+n}],
    journalEntryCounts:{Hadir:1,Izin:0,Sakit:0,Alpa:0},
  };
  return {
    student_id:STUDENT,report_month:MONTH+'-01',snapshot_hash:snapshotDigest(source),
    snapshot_data:source,status:'draft',
  };
}
async function insert(records){
  const query=new URLSearchParams({
    on_conflict:'student_id,report_month,snapshot_hash',
    select:'id,snapshot_hash,created_at',
  });
  const response=await fetch(base+'/student_report_draft_archives?'+query,{
    method:'POST',headers:{...headers,'Content-Type':'application/json',
      Prefer:'resolution=ignore-duplicates,return=representation'},
    redirect:'manual',body:JSON.stringify(records),
  });
  const body=await response.json().catch(()=>null);
  assert.ok(response.ok,JSON.stringify({status:response.status,body}));
  return body;
}
async function page(cursor,month=MONTH){
  const response=await fetch(base+'/'+buildDraftHistoryQuery(STUDENT,month,cursor),{
    method:'GET',headers,redirect:'manual',
  });
  const raw=await response.json().catch(()=>null);
  assert.ok(response.ok,JSON.stringify({status:response.status,raw}));
  return formatDraftHistoryPage(raw,STUDENT,month);
}
test('M-036 real PostgREST retrieves 45 same-timestamp archived snapshots in stable 20/20/5 pages',async()=>{
  const inserted=await insert(Array.from({length:45},(_,i)=>record(i)));
  assert.equal(inserted.length,45);
  // One bulk insert uses one transaction and hence the same now() timestamp.
  assert.equal(new Set(inserted.map(x=>x.created_at)).size,1);
  const pages=[];
  let cursor=null;
  for(let n=0;n<5;n++){
    const result=await page(cursor);
    pages.push(result);
    if(!result.hasMore)break;
    assert.ok(result.nextCursor);
    assert.notEqual(cursor,result.nextCursor);
    cursor=result.nextCursor;
  }
  assert.equal(pages.length,3);
  assert.deepEqual(pages.map(p=>p.archives.length),[20,20,5]);
  const ids=pages.flatMap(p=>p.archives.map(x=>x.id));
  assert.equal(ids.length,45);
  assert.equal(new Set(ids).size,45);
  assert.equal(new Set(pages.flatMap(p=>p.archives.map(x=>x.hash))).size,45);
  for(const part of pages){
    for(const item of part.archives){
      assert.equal(item.studentId,STUDENT);
      assert.equal(item.month,MONTH);
      assert.equal(item.status,'draft');
    }
  }
  // New inserts are visible at top but must not shift old keyset pages.
  const topBefore=pages[0].archives[0].id;
  const insertedNew=await insert(record(1000));
  assert.equal(insertedNew.length,1);
  const current=await page(null);
  assert.equal(current.archives[0].id,insertedNew[0].id);
  assert.equal(current.archives[1].id,topBefore);
  const older=await page(pages[0].nextCursor);
  assert.deepEqual(older.archives.map(x=>x.id),pages[1].archives.map(x=>x.id));
});


test('M-037 real PostgREST paginates 42 snapshots with distinct microseconds inside one millisecond',async()=>{
  const month='2026-09';
  const synthetic=Array.from({length:42},(_,i)=>{
    const item=record(2000+i);
    item.report_month=month+'-01';
    item.snapshot_data.month=month;
    item.snapshot_hash=snapshotDigest(item.snapshot_data);
    // 123000–123041 microseconds: all collapse to the same 123ms in JS Date.
    // Each instant must retain its database ordering and exact keyset cursor.
    item.created_at='2026-10-24T06:12:18.'+String(123000+i)+'+00:00';
    return item;
  });
  const inserted=await insert(synthetic);
  assert.equal(inserted.length,42);
  assert.equal(new Set(inserted.map(item=>item.created_at)).size,42);
  const idByHash=new Map(inserted.map(item=>[item.snapshot_hash,item.id]));
  let cursor=null;
  const ids=[],sizes=[];
  for(let pageIndex=0;pageIndex<3;pageIndex++){
    const result=await page(cursor,month);
    sizes.push(result.archives.length);
    ids.push(...result.archives.map(item=>item.id));
    for(const entry of result.archives){
      assert.equal(entry.month,month);
      assert.equal(entry.studentId,STUDENT);
    }
    if(pageIndex<2){
      assert.equal(result.hasMore,true);
      assert.ok(result.nextCursor);
    }else{
      assert.equal(result.hasMore,false);
      assert.equal(result.nextCursor,null);
    }
    cursor=result.nextCursor;
  }
  assert.deepEqual(sizes,[20,20,2]);
  assert.equal(new Set(ids).size,42);
  // Reverse creation order exactly: UUIDs must not override timestamp micros.
  assert.deepEqual(ids,synthetic.slice().reverse().map(item=>idByHash.get(item.snapshot_hash)));
});
