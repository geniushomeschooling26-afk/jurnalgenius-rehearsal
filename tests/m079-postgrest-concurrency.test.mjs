// M-079: disposable PostgREST concurrency test, run ONLY in Docker-internal client.
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';

const base=process.env.JG_M077_TEST_BASE;
const secret=process.env.JG_M077_JWT_SECRET;
if(base!=='http://m077-rest:3001'||!secret||secret.length<32||
  process.env.SUPABASE_URL||process.env.SUPABASE_SECRET_KEY||
  process.env.PGHOST||process.env.PGPASSWORD){
  throw Error('M079_DISPOSABLE_INTERNAL_DOCKER_ONLY');
}
const enc=x=>Buffer.from(JSON.stringify(x)).toString('base64url');
const issued=Math.floor(Date.now()/1000);
const payload=enc({alg:'HS256',typ:'JWT'})+'.'+
  enc({role:'service_role',iat:issued,exp:issued+1800});
const bearer=payload+'.'+crypto.createHmac('sha256',secret).update(payload).digest('base64url');
const student='20000000-0000-4000-8000-000000000071';
const journal='30000000-0000-4000-8000-000000000079';
const firstHash='a'.repeat(64);
const staleHash='b'.repeat(64);
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));

async function request(path,{method='GET',body}={}){
  const response=await fetch(base+'/'+path,{
    method,redirect:'manual',signal:AbortSignal.timeout(15000),
    headers:{Authorization:'Bearer '+bearer,
      ...(body?{'Content-Type':'application/json'}:{})},
    ...(body?{body:JSON.stringify(body)}:{}),
  });
  return {status:response.status,body:await response.json().catch(()=>null)};
}
const snapshot={
  reportType:'internal_preview',finalized:false,issuable:false,
  student:{id:student,code:'M010-S1',name:'Siswa M010 A',
    level:'SD',category:'SD',isActive:true},
  month:'2026-02',
  profile:{studentId:student,version:0,nis:'',className:'',
    birthPlace:'',birthDate:'',program:'',guardianName:'',
    guardianPhone:'',guardianAddress:'',registeredOn:'',updatedAt:null},
  attitudes:{studentId:student,month:'2026-02',version:0,
    scaleVersion:'draft-abcd-v1',kerajinan:'',kesopanan:'',
    kedisiplinan:'',tanggungJawab:'',toleransi:'',komunikasi:'',
    updatedAt:null},
  counselor:null,activities:[],activityTruncated:false,
  journalEntryCount:0,
  journalEntryCounts:{Hadir:0,Sakit:0,Izin:0,Alpa:0},
  missing:['M079 synthetic test profile is intentionally incomplete'],
  warnings:['M079 internal preview only'],
};
const archive=hash=>request('rpc/m058_multisource_archive_candidate',{
  method:'POST',body:{p_student_id:student,p_month:'2026-02-01',
    p_hash:hash,p_snapshot:snapshot},
});
const archivePath='student_report_draft_archives?student_id=eq.'+
  student+'&report_month=eq.2026-02-01&select=id,snapshot_hash,snapshot_data,status';
let archiveId=null;

test('M-079 six concurrent identical requests create once and reuse five times',async()=>{
  const responses=await Promise.all(Array.from({length:6},()=>archive(firstHash)));
  for(const response of responses)
    assert.equal(response.status,200,JSON.stringify(response));
  const results=responses.map(r=>r.body);
  assert.equal(results.filter(x=>x.success===true&&x.status==='created').length,1,
    JSON.stringify(results));
  assert.equal(results.filter(x=>x.success===true&&x.status==='reused').length,5,
    JSON.stringify(results));
  assert.equal(new Set(results.map(x=>x.id)).size,1);
  archiveId=results[0].id;
  assert.ok(archiveId);
  const saved=await request(archivePath);
  assert.equal(saved.status,200,JSON.stringify(saved));
  assert.equal(saved.body.length,1);
  assert.equal(saved.body[0].id,archiveId);
  assert.equal(saved.body[0].snapshot_hash,firstHash);
  assert.equal(saved.body[0].status,'draft');
  assert.deepEqual(saved.body[0].snapshot_data,snapshot);
});

test('M-079 uncommitted phantom journal writer delays and invalidates stale archive',async()=>{
  assert.ok(archiveId,'prior concurrent create test must pass');
  const newJournal=await request('journals',{method:'POST',body:{
    id:journal,session_key:'M079-FEB-UNLINKED',
    teacher_id:'10000000-0000-4000-8000-000000000071',
    subject_id:'11000000-0000-4000-8000-000000000071',
    journal_date:'2026-02-20',material:'M079 phantom test material',
  }});
  assert.equal(newJournal.status,201,JSON.stringify(newJournal));

  // Writer RPC inserts a synthetic attendance row, then holds its transaction.
  const writer=request('rpc/m079_insert_phantom_and_hold',{
    method:'POST',body:{p_journal_id:journal,p_student_id:student},
  });
  let observed=false;
  for(let i=0;i<60;i++){
    const check=await request('rpc/m079_writer_lock_active',{
      method:'POST',body:{},
    });
    assert.equal(check.status,200,JSON.stringify(check));
    if(check.body===true){observed=true;break;}
    await sleep(50);
  }
  assert.ok(observed,'M079_PHANTOM_LOCK_NOT_OBSERVED');

  let finished=false;
  const competing=archive(staleHash).then(x=>{finished=true;return x;});
  await sleep(250);
  assert.equal(finished,false,'M079_STALE_ARCHIVE_DID_NOT_WAIT');
  const committed=await writer;
  assert.equal(committed.status,200,JSON.stringify(committed));
  assert.deepEqual(committed.body,{success:true,status:'writer_committed'});
  const rejected=await competing;
  assert.equal(rejected.status,200,JSON.stringify(rejected));
  assert.deepEqual(rejected.body,{success:false,code:'JOURNALS_CHANGED'});
  const saved=await request(archivePath);
  assert.equal(saved.status,200,JSON.stringify(saved));
  assert.equal(saved.body.length,1);
  assert.equal(saved.body[0].id,archiveId);
  assert.equal(saved.body[0].snapshot_hash,firstHash);
});

test('M-079 internal test RPCs deny anonymous callers',async()=>{
  for(const name of ['m079_insert_phantom_and_hold','m079_writer_lock_active']){
    const r=await fetch(base+'/rpc/'+name,{
      method:'POST',signal:AbortSignal.timeout(10000),
      headers:{'Content-Type':'application/json'},
      body:'{}',
    });
    assert.ok([401,403,404].includes(r.status),
      'M079_ANON_RPC_EXPOSED '+name+' HTTP '+r.status);
  }
});
