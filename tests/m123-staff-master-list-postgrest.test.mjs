// M-123: actual M-116 preview list handler + atomic DB RPC via internal Docker.
// Never runs against school Supabase, hosted Preview or Production.
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {executePreviewStaffMasterList}
  from '../server/api/_lib/staffMasterPreviewRead.js';
import {STAFF_SESSION_COOKIE,staffSessionDigestFromRequest}
  from '../server/api/_lib/staffIndividualSession.js';

const base=process.env.JG_M077_TEST_BASE,secret=process.env.JG_M077_JWT_SECRET;
if(base!=='http://m077-rest:3001'||typeof secret!=='string'
  ||secret.length<32||process.env.SUPABASE_URL
  ||process.env.SUPABASE_SECRET_KEY||process.env.PGHOST
  ||process.env.PGPASSWORD)
  throw Error('M123_DISPOSABLE_INTERNAL_DOCKER_ONLY');

const enc=x=>Buffer.from(JSON.stringify(x)).toString('base64url');
const now=Math.floor(Date.now()/1000);
const signed=enc({alg:'HS256',typ:'JWT'})+'.'+
  enc({role:'service_role',iat:now,exp:now+1800});
const jwt=signed+'.'+crypto.createHmac('sha256',secret)
  .update(signed).digest('base64url');
const ORIGIN='https://staff.jurnal.example',ADMIN=
  '47000000-0000-4000-8000-000000000001';
const TEACHER='10000000-0000-4000-8000-000000000071';
const env={
  VERCEL_ENV:'preview',JG_STAFF_MASTER_CUTOVER:'preview',
  JG_STAFF_MASTER_ORIGIN:ORIGIN,
  JG_STAFF_MASTER_CSRF_SECRET:'S'.repeat(48),
  SUPABASE_URL:'https://jbalmcdlclnipljkurpe.supabase.co',
  SUPABASE_SECRET_KEY:'sb_secret_'+'S'.repeat(40),
};
const session=n=>Buffer.alloc(32,n).toString('base64url');
function request(resource='teachers',n=46,headers={}){
  return {method:'GET',url:'/api/admin/'+resource,
    headers:{host:'staff.jurnal.example','sec-fetch-site':'same-origin',
      'x-jg-staff-mode':'preview',
      cookie:STAFF_SESSION_COOKIE+'='+session(n),...headers}};
}
function response(){
  const map=new Map();
  return {statusCode:200,body:null,headersSent:false,writableEnded:false,
    setHeader(k,v){map.set(k.toLowerCase(),v);},
    getHeader(k){return map.get(k.toLowerCase());},
    status(c){this.statusCode=c;return this;},
    json(x){this.body=x;this.headersSent=true;this.writableEnded=true;
      return this;},
  };
}
async function api(path,{method='GET',data,anonymous=false}={}){
  const r=await fetch(base+'/'+path,{
    method,redirect:'manual',signal:AbortSignal.timeout(20000),
    headers:{...(!anonymous?{Authorization:'Bearer '+jwt}:{}),
      ...(data!==undefined?{'Content-Type':'application/json'}:{}),
      Prefer:'return=representation'},
    ...(data!==undefined?{body:JSON.stringify(data)}:{})});
  const t=await r.text();let body=null;
  try{body=t?JSON.parse(t):null;}catch{body=t;}
  return {status:r.status,body};
}
const rpc=(name,data={},options={})=>api('rpc/'+name,{
  method:'POST',data,...options,
});
const digest=n=>staffSessionDigestFromRequest(request('teachers',n));
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const read=(resource,n=46)=>rpc('m116_master_list_for_staff',{
  p_session_digest:digest(n),p_resource:resource,
});
async function run(req=request(),rate=true){
  const out=response(),paths=[];
  const rest=async(path,options)=>{
    paths.push(path);
    return fetch(base+'/'+path,{
      method:options.method,redirect:'manual',
      signal:AbortSignal.timeout(20000),
      headers:{Authorization:'Bearer '+jwt,'Content-Type':'application/json'},
      body:options.body,
    });
  };
  await executePreviewStaffMasterList(req,out,{
    env,rest,limiter:async()=>rate,
  });
  return {out,paths};
}
async function observeEpochLock(completed){
  for(let i=0;i<80;i++){
    const r=await rpc('m082_epoch_reader_active');
    assert.equal(r.status,200,JSON.stringify(r));
    if(r.body===true)return;
    if(completed())break;
    await sleep(25);
  }
  throw Error('M123_EPOCH_ROW_LOCK_NOT_OBSERVED');
}
for(let i=0;i<75;i++){
  const r=await read('teacher');
  if(r.status===200&&r.body?.success===true&&r.body?.actorId===ADMIN)break;
  if(i===74)throw Error('M123_SQL_OR_POSTGREST_SCHEMA_NOT_READY '+JSON.stringify(r));
  await sleep(100);
}

test('M-123 teacher GET returns canonical source-backed rows through exactly one SQL RPC',async()=>{
  const direct=await read('teacher');
  assert.equal(direct.status,200,JSON.stringify(direct));
  assert.equal(direct.body.actorId,ADMIN);
  assert.equal(direct.body.staffRole,'academic_admin');
  assert.ok(Number.isSafeInteger(direct.body.masterEpoch));
  assert.ok(direct.body.records.length>=2);
  assert.ok(direct.body.records.some(row=>row.id===TEACHER));
  assert.ok(direct.body.records.some(row=>row.code==='m111-legacy-teach'));
  for(const row of direct.body.records){
    assert.deepEqual(Object.keys(row).sort(),
      ['id','code','name','isActive','createdAt','updatedAt'].sort());
    assert.match(row.code,/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
  }
  const {out,paths}=await run();
  assert.equal(out.statusCode,200,JSON.stringify(out.body));
  assert.deepEqual(paths,['rpc/m116_master_list_for_staff']);
  assert.deepEqual(out.body.teachers.map(x=>x.id).sort(),
    direct.body.records.map(x=>x.id).sort());
  assert.equal(out.body.subjects,undefined);
  assert.equal(out.body.source,'supabase');
  assert.equal(out.getHeader('Cache-Control'),'no-store, private');
  assert.doesNotMatch(JSON.stringify(out.body),
    /actorId|staffRole|masterEpoch|sessionDigest|staffId/);
});

test('M-123 subject GET is separately authorized and preserves original UI response shape',async()=>{
  const direct=await read('subject',47);
  assert.equal(direct.status,200,JSON.stringify(direct));
  assert.equal(direct.body.resource,'subject');
  assert.ok(direct.body.records.length>=2);
  assert.ok(direct.body.records.some(row=>row.code==='m111-legacy-subject'));
  const {out,paths}=await run(request('subjects',47));
  assert.equal(out.statusCode,200,JSON.stringify(out.body));
  assert.deepEqual(paths,['rpc/m116_master_list_for_staff']);
  assert.equal(out.body.teachers,undefined);
  assert.deepEqual(out.body.subjects.map(x=>x.id).sort(),
    direct.body.records.map(x=>x.id).sort());
  assert.ok(Number.isInteger(out.body.databaseDurationMs));
  assert.equal(out.body.success,true);
});

test('M-123 unknown resource, revoked/stale sessions and anonymous SQL execution fail closed',async()=>{
  for(const params of [
    {p_session_digest:'not-a-digest',p_resource:'teacher'},
    {p_session_digest:digest(46),p_resource:'student'},
    {p_session_digest:digest(42),p_resource:'teacher'},
    {p_session_digest:'9'.repeat(64),p_resource:'subject'},
  ]){
    const r=await rpc('m116_master_list_for_staff',params);
    assert.equal(r.status,200,JSON.stringify(r));
    assert.equal(r.body,null,JSON.stringify(r));
  }
  const anon=await rpc('m116_master_list_for_staff',{
    p_session_digest:digest(46),p_resource:'teacher',
  },{anonymous:true});
  assert.ok([401,403,404].includes(anon.status),JSON.stringify(anon));
  const anonHold=await rpc('m123_hold_master_list',{
    p_session_digest:digest(46),p_resource:'teacher',p_hold_ms:200,
  },{anonymous:true});
  assert.ok([401,403,404].includes(anonHold.status),JSON.stringify(anonHold));
  const rawSessions=await api('m047_staff_sessions?select=session_digest');
  assert.ok([401,403,404].includes(rawSessions.status));
  for(const req of [
    request('teachers',46,{'sec-fetch-site':'cross-site'}),
    request('teachers',46,{cookie:''}),
    request('teachers',46,{host:'other.example'}),
    {...request(),method:'POST'},
  ]){
    const result=await run(req);
    assert.ok([401,403,405].includes(result.out.statusCode),
      JSON.stringify(result.out.body));
    assert.equal(result.paths.length,0);
  }
});

test('M-123 master epoch writer waits until atomic teacher list read finishes',async()=>{
  const before=await read('teacher',46);
  assert.equal(before.status,200);
  const original=await api('teachers?id=eq.'+TEACHER+
    '&select=is_active');
  assert.equal(original.status,200,JSON.stringify(original));
  assert.equal(original.body.length,1);
  let readDone=false,writeDone=false;
  const held=rpc('m123_hold_master_list',{
    p_session_digest:digest(46),p_resource:'teacher',p_hold_ms:1200,
  }).then(r=>{readDone=true;return r;});
  await observeEpochLock(()=>readDone);
  const write=rpc('m108_guarded_master_write',{
    p_session_digest:digest(47),
    p_resource:'teacher',p_operation:'status',
    p_master_id:TEACHER,p_code:null,p_name:null,
    p_active:original.body[0].is_active,
    p_expected_epoch:before.body.masterEpoch,
    p_request_id:'m123-atomic-list-epoch-race',p_hold_ms:0,
  }).then(r=>{writeDone=true;return r;});
  await sleep(150);
  assert.equal(writeDone,false,'M123_WRITER_BYPASSED_LIST_EPOCH_LOCK');
  const result=await held;
  assert.equal(result.status,200,JSON.stringify(result));
  assert.equal(result.body?.success,true);
  assert.equal(result.body.masterEpoch,before.body.masterEpoch);
  const changed=await write;
  assert.equal(changed.status,200,JSON.stringify(changed));
  assert.equal(changed.body?.success,true,JSON.stringify(changed));
  const after=await read('teacher');
  assert.equal(after.status,200);
  assert.equal(after.body.masterEpoch,before.body.masterEpoch+1);
  const audit=await api(
    'm107_master_write_audits?request_id=eq.m123-atomic-list-epoch-race&select=actor_id');
  assert.equal(audit.status,200,JSON.stringify(audit));
  assert.equal(audit.body.length,1);
  assert.equal(audit.body[0].actor_id,ADMIN);
});

test('M-123 source bypass stays denied and M-122 baseline sessions/grants remain intact',async()=>{
  assert.equal((await read('subject',47)).status,200);
  for(const table of ['teachers','subjects']){
    const attempt=await api(table,{method:'POST',data:{
      code:'m123-direct-forbidden',name:'M123 Bypass Forbidden',
    }});
    assert.ok([401,403,404].includes(attempt.status),JSON.stringify(attempt));
  }
  const archives=await api('student_report_draft_archives?select=id');
  assert.equal(archives.status,200,JSON.stringify(archives));
  assert.equal(archives.body.length,13);
  const session46=await read('teacher',46);
  const session47=await read('subject',47);
  assert.equal(session46.body?.actorId,ADMIN);
  assert.equal(session47.body?.actorId,ADMIN);
});
