// M-112: real server cookie+CSRF through dormant bridge into private M-111
// master writer, disposable internal Docker. NO active school route.
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {executeDormantStaffMasterMutation}
  from '../server/api/_lib/staffMasterTransactionBridge.js';
import {STAFF_SESSION_COOKIE,makeStaffSessionCsrfToken,
  staffSessionDigestFromRequest} from '../server/api/_lib/staffIndividualSession.js';
const base=process.env.JG_M077_TEST_BASE,secret=process.env.JG_M077_JWT_SECRET;
if(base!=='http://m077-rest:3001'||!secret||secret.length<32||
  process.env.SUPABASE_URL||process.env.SUPABASE_SECRET_KEY||
  process.env.PGHOST||process.env.PGPASSWORD)
  throw Error('M112_DISPOSABLE_INTERNAL_DOCKER_ONLY');
const ORIGIN='https://jurnal.example',CSRF_SECRET='S'.repeat(48);
const ACTOR='47000000-0000-4000-8000-000000000001';
const TEACHER='10000000-0000-4000-8000-000000000071';
const SUBJECT='11000000-0000-4000-8000-000000000071';
const enc=x=>Buffer.from(JSON.stringify(x)).toString('base64url');
const now=Math.floor(Date.now()/1000);
const unsigned=enc({alg:'HS256',typ:'JWT'})+'.'+enc({role:'service_role',iat:now,exp:now+1800});
const jwt=unsigned+'.'+crypto.createHmac('sha256',secret).update(unsigned).digest('base64url');
async function api(path,{method='GET',data,anonymous=false}={}){
  const response=await fetch(base+'/'+path,{method,redirect:'manual',
    signal:AbortSignal.timeout(20000),
    headers:{...(!anonymous?{Authorization:'Bearer '+jwt}:{}),
      ...(data!==undefined?{'Content-Type':'application/json'}:{}),
      Prefer:'return=representation'},
    ...(data!==undefined?{body:JSON.stringify(data)}:{})});
  const raw=await response.text();let body=null;
  try{body=raw?JSON.parse(raw):null;}catch{body=raw;}
  return {status:response.status,body};
}
const rpc=(name,data={},extra)=>api('rpc/'+name,{method:'POST',data,...extra});
const epoch=async()=>{
  const r=await api('m082_master_epoch?id=eq.1&select=revision');
  assert.equal(r.status,200,JSON.stringify(r));return Number(r.body[0].revision);
};
const audits=id=>api('m107_master_write_audits?request_id=eq.'+id+
  '&select=request_id,actor_id');
const store={async resolve(digest){
  const r=await rpc('m112_resolve_staff_session',{p_digest:digest});
  if(r.status!==200)throw Error('M112_RESOLVER_UNAVAILABLE');
  return r.body;
}};
async function transaction(params){
  const r=await rpc('m108_guarded_master_write',{
    p_session_digest:params.sessionDigest,
    p_resource:params.resource,p_operation:params.operation,
    p_master_id:params.masterId,p_code:params.code,p_name:params.name,
    p_active:params.active,p_expected_epoch:params.expectedEpoch,
    p_request_id:params.requestId,p_hold_ms:0});
  if([400,409].includes(r.status)&&r.body?.code==='23505')
    return {success:false,code:'MASTER_DUPLICATE'};
  if(r.status!==200)throw Error('M112_DB_TRANSACTION_ERROR');
  return r.body;
}
const token=n=>Buffer.alloc(32,n).toString('base64url');
function request(n,resource='teachers',operation='create',body,overrides={}){
  const url='/api/admin/'+resource+
    (operation==='create'?'':operation==='status'
      ?'/'+(resource==='teachers'?TEACHER:SUBJECT)+'/status'
      :'/'+(resource==='teachers'?TEACHER:SUBJECT));
  const req={
    url,method:operation==='create'?'POST':'PATCH',
    headers:{cookie:STAFF_SESSION_COOKIE+'='+token(n),
      origin:ORIGIN,'sec-fetch-site':'same-origin',
      'content-type':'application/json'},
    body:body||{code:'M112 Pilot Guru',name:'M112 Guru Baru',
      expectedEpoch:0,requestId:'m112-default-create'},
  };
  req.headers['x-jg-staff-csrf']=makeStaffSessionCsrfToken(req,{
    secret:CSRF_SECRET});
  return {...req,...overrides,headers:{...req.headers,...overrides.headers}};
}
function response(){
  const headers=new Map();
  return {statusCode:200,body:null,headersSent:false,writableEnded:false,
    setHeader(k,v){headers.set(k.toLowerCase(),v);},
    getHeader(k){return headers.get(k.toLowerCase());},
    status(s){this.statusCode=s;return this;},
    json(b){this.body=b;this.headersSent=true;this.writableEnded=true;return this;}};
}
async function run(req,tx=transaction){
  const calls={txn:0,rate:0};
  const res=response();
  await executeDormantStaffMasterMutation(req,res,{
    enabled:true,store,expectedOrigin:ORIGIN,csrfSecret:CSRF_SECRET,
    rateLimiter:async()=>{calls.rate++;return true;},
    transactionalMaster:async data=>{calls.txn++;return tx(data);},
  });
  return {res,calls};
}
for(let i=0;i<75;i++){
  const r=await rpc('m112_resolve_staff_session',{
    p_digest:staffSessionDigestFromRequest(request(42))});
  if(r.status===200&&r.body?.staffId===ACTOR)break;
  if(i===74)throw Error('M112_SCHEMA_CACHE_NOT_READY '+JSON.stringify(r));
  await new Promise(done=>setTimeout(done,100));
}

test('M-112 real cookie+CSRF calls private teacher create and subject status atomically',async()=>{
  let before=await epoch();
  const r=await run(request(42,'teachers','create',{
    code:'Guru Integrasi M112',name:'M112 Guru Integrasi',
    expectedEpoch:before,requestId:'m112-bridge-teacher-create'}));
  assert.equal(r.res.statusCode,201,JSON.stringify(r.res.body));
  assert.equal(r.calls.txn,1);
  assert.equal(r.res.body.master.resource,'teacher');
  assert.equal(r.res.body.master.epoch,before+1);
  const created=await api('teachers?id=eq.'+r.res.body.master.id+'&select=code,name');
  assert.equal(created.status,200,JSON.stringify(created));
  assert.equal(created.body[0].code,'guru-integrasi-m112');
  assert.equal((await audits('m112-bridge-teacher-create')).body[0].actor_id,ACTOR);
  before=await epoch();
  const status=await run(request(42,'subjects','status',{
    isActive:true,expectedEpoch:before,requestId:'m112-bridge-subject-status'}));
  assert.equal(status.res.statusCode,200,JSON.stringify(status.res.body));
  assert.equal(status.res.body.master.id,SUBJECT);
  assert.equal(await epoch(),before+1);
});

test('M-112 invalid origin, forged CSRF, body identity, and wrong role never write',async()=>{
  const e=await epoch();
  const valid={code:'Guru Aman',name:'M112 Guru Aman',expectedEpoch:e,
    requestId:'m112-guard-negative'};
  for(const req of [
    request(42,'teachers','create',valid,{headers:{origin:'https://evil.example'}}),
    request(42,'teachers','create',valid,{headers:{'x-jg-staff-csrf':'forged'}}),
    request(42,'teachers','create',{...valid,staffId:ACTOR}),
    request(42,'teachers','create',{...valid,sessionDigest:'0'.repeat(64)}),
    request(42,'teachers','create',valid,{url:'/api/admin/teachers/../teachers'}),
    request(42,'teachers','create',valid,{method:'GET'}),
    request(42,'teachers','create',valid,{headers:{cookie:''}}),
    request(45,'teachers','create',valid),
  ]){
    const out=await run(req);
    assert.ok([401,403,404,405,422].includes(out.res.statusCode),
      'M112_NEGATIVE_ACCEPTED '+JSON.stringify(out.res.body));
    assert.equal(out.calls.txn,0);
  }
  assert.equal(await epoch(),e);
  assert.equal((await audits('m112-guard-negative')).body.length,0);
});

test('M-112 stale epoch and lowercase casefold duplicate reject without audit',async()=>{
  let before=await epoch();
  const stale=await run(request(42,'teachers','create',{
    code:'m112-stale',name:'M112 Stale Guru',
    expectedEpoch:before+3,requestId:'m112-stale-epoch'}));
  assert.equal(stale.res.statusCode,409,JSON.stringify(stale.res.body));
  assert.equal(stale.res.body.error.code,'VERSION_CONFLICT');
  const duplicate=await run(request(42,'teachers','create',{
    code:'m111-legacy-teach',name:'M112 Unique Guru',
    expectedEpoch:before,requestId:'m112-db-duplicate'}));
  assert.equal(duplicate.res.statusCode,409,JSON.stringify(duplicate.res.body));
  assert.equal(duplicate.res.body.error.code,'MASTER_DUPLICATE');
  assert.equal(await epoch(),before);
  assert.equal((await audits('m112-stale-epoch')).body.length,0);
  assert.equal((await audits('m112-db-duplicate')).body.length,0);
  const anon=await rpc('m112_resolve_staff_session',{
    p_digest:staffSessionDigestFromRequest(request(42))
  },{anonymous:true});
  assert.ok([401,403,404].includes(anon.status));
  for(const table of ['teachers','subjects']){
    const denied=await api(table,{method:'POST',data:{
      code:'m112-direct',name:'M112 Direct Forbidden'}});
    assert.ok([401,403,404].includes(denied.status));
  }
});

test('M-112 role downgrade BETWEEN cookie resolution and DB write prevents mutation',async()=>{
  const before=await epoch();
  const req=request(44,'teachers','create',{
    code:'m112-should-never-exist',name:'M112 Denied After Role',
    expectedEpoch:before,requestId:'m112-downgrade-race'});
  const old=await store.resolve(staffSessionDigestFromRequest(req));
  assert.equal(old.staffId,ACTOR);
  let demotions=0;
  const out=await run(req,async params=>{
    const demoted=await rpc('m109_set_test_staff_role',{p_role:'academic_auditor'});
    assert.equal(demoted.body?.success,true,JSON.stringify(demoted));
    demotions++;
    return transaction(params);
  });
  assert.equal(demotions,1);
  assert.equal(out.calls.txn,1);
  assert.equal(out.res.statusCode,403,JSON.stringify(out.res.body));
  assert.equal(out.res.body.error.code,'STAFF_MASTER_DENIED');
  assert.equal(await epoch(),before);
  assert.equal((await audits('m112-downgrade-race')).body.length,0);
  const restored=await rpc('m109_set_test_staff_role',{p_role:'academic_admin'});
  assert.equal(restored.body?.success,true,JSON.stringify(restored));
  assert.equal(await store.resolve(staffSessionDigestFromRequest(req)),null);
  const reused=await run(req);
  assert.equal(reused.res.statusCode,401);
  assert.equal(reused.calls.txn,0);
});
