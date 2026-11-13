// M-113: six master actions + source-backed reply from ONE DB transaction.
// Disconnected from all active school routes; Docker-internal only.
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {executeDormantStaffMasterMutation}
  from '../server/api/_lib/staffMasterTransactionBridge.js';
import {STAFF_SESSION_COOKIE,makeStaffSessionCsrfToken,
  staffSessionDigestFromRequest} from '../server/api/_lib/staffIndividualSession.js';
const base=process.env.JG_M077_TEST_BASE,secret=process.env.JG_M077_JWT_SECRET;
if(base!=='http://m077-rest:3001'||!secret||secret.length<32
  ||process.env.SUPABASE_URL||process.env.SUPABASE_SECRET_KEY
  ||process.env.PGHOST||process.env.PGPASSWORD)
  throw Error('M113_DISPOSABLE_INTERNAL_DOCKER_ONLY');
const ORIGIN='https://jurnal.example',CSRF_SECRET='J'.repeat(48);
const ADMIN='47000000-0000-4000-8000-000000000001';
const T='10000000-0000-4000-8000-000000000071';
const S='11000000-0000-4000-8000-000000000071';
const enc=x=>Buffer.from(JSON.stringify(x)).toString('base64url');
const now=Math.floor(Date.now()/1000);
const unsigned=enc({alg:'HS256',typ:'JWT'})+'.'+enc({role:'service_role',iat:now,exp:now+1800});
const jwt=unsigned+'.'+crypto.createHmac('sha256',secret)
  .update(unsigned).digest('base64url');
const token=n=>Buffer.alloc(32,n).toString('base64url');
async function api(path,{method='GET',data,anonymous=false}={}){
  const res=await fetch(base+'/'+path,{
    method,redirect:'manual',signal:AbortSignal.timeout(20000),
    headers:{...(!anonymous?{Authorization:'Bearer '+jwt}:{}),
      ...(data!==undefined?{'Content-Type':'application/json'}:{}),
      Prefer:'return=representation'},
    ...(data!==undefined?{body:JSON.stringify(data)}:{})});
  const raw=await res.text();let body=null;
  try{body=raw?JSON.parse(raw):null;}catch{body=raw;}
  return {status:res.status,body};
}
const rpc=(name,data={},extra)=>api('rpc/'+name,{method:'POST',data,...extra});
const epoch=async()=>{
  const r=await api('m082_master_epoch?id=eq.1&select=revision');
  assert.equal(r.status,200,JSON.stringify(r));return Number(r.body[0].revision);
};
const audits=id=>api('m107_master_write_audits?request_id=eq.'+id+
  '&select=actor_id,master_id,operation');
const store={async resolve(digest){
  const x=await rpc('m112_resolve_staff_session',{p_digest:digest});
  if(x.status!==200)throw Error('M113_PRIVATE_STAFF_LOOKUP_FAILED');
  return x.body;
}};
async function transactional(params){
  const x=await rpc('m113_master_write_with_row',{
    p_session_digest:params.sessionDigest,
    p_resource:params.resource,p_operation:params.operation,
    p_master_id:params.masterId,p_code:params.code,p_name:params.name,
    p_active:params.active,p_expected_epoch:params.expectedEpoch,
    p_request_id:params.requestId,p_hold_ms:0});
  if(x.status!==200)throw Error('M113_MASTER_DB_ERROR '+JSON.stringify(x));
  return x.body;
}
function request(resource,operation,id,body,n=46){
  const route='/api/admin/'+resource+
    (operation==='create'?'':'/'+id+(operation==='status'?'/status':''));
  const req={url:route,method:operation==='create'?'POST':'PATCH',
    headers:{cookie:STAFF_SESSION_COOKIE+'='+token(n),
      origin:ORIGIN,'sec-fetch-site':'same-origin',
      'content-type':'application/json'},body};
  req.headers['x-jg-staff-csrf']=makeStaffSessionCsrfToken(req,{secret:CSRF_SECRET});
  return req;
}
function response(){
  const headers=new Map();
  return {statusCode:200,body:null,headersSent:false,writableEnded:false,
    setHeader(k,v){headers.set(k.toLowerCase(),v);},
    getHeader(k){return headers.get(k.toLowerCase());},
    status(n){this.statusCode=n;return this;},
    json(b){this.body=b;this.headersSent=true;this.writableEnded=true;return this;}};
}
async function run(req,txn=transactional){
  const count={transactions:0};
  const res=response();
  await executeDormantStaffMasterMutation(req,res,{
    enabled:true,responseShape:'record',store,expectedOrigin:ORIGIN,
    csrfSecret:CSRF_SECRET,rateLimiter:async()=>true,
    transactionalMaster:async x=>{count.transactions++;return txn(x);}
  });
  return {res,count};
}
function checkRecord(out,resource,expectedStatus){
  assert.equal(out.res.statusCode,expectedStatus,JSON.stringify(out.res.body));
  assert.equal(out.count.transactions,1);
  const key=resource==='teachers'?'teacher':'subject';
  assert.deepEqual(Object.keys(out.res.body).sort(),
    ['databaseDurationMs','source','success',key].sort());
  assert.equal(out.res.body.success,true);
  assert.equal(out.res.body.source,'supabase');
  assert.ok(Number.isInteger(out.res.body.databaseDurationMs));
  const row=out.res.body[key];
  assert.deepEqual(Object.keys(row).sort(),
    ['code','createdAt','id','isActive','name','updatedAt'].sort());
  assert.ok(typeof row.name==='string'&&typeof row.code==='string');
  assert.ok(Number.isFinite(Date.parse(row.createdAt)));
  assert.ok(Number.isFinite(Date.parse(row.updatedAt)));
  return row;
}
for(let i=0;i<75;i++){
  const x=await rpc('m112_resolve_staff_session',{
    p_digest:staffSessionDigestFromRequest(request('teachers','create',null,{},46))
  });
  if(x.status===200&&x.body?.staffId===ADMIN)break;
  if(i===74)throw Error('M113_COOKIE_SESSION_NOT_READY '+JSON.stringify(x));
  await new Promise(resolve=>setTimeout(resolve,100));
}

test('M-113 all six teacher/subject create, update, status actions return source-backed rows',async()=>{
  let e=await epoch();
  const t0=checkRecord(await run(request('teachers','create',null,{
    code:'M113 Guru Satu',name:'M113 Guru Pertama',
    expectedEpoch:e,requestId:'m113-teacher-create'})),'teachers',201);
  assert.equal(t0.code,'m113-guru-satu');
  assert.equal((await audits('m113-teacher-create')).body[0].actor_id,ADMIN);
  assert.equal(await epoch(),++e);

  const t1=checkRecord(await run(request('teachers','update',T,{
    code:'M113 Guru Lintas',name:'M113 Guru Lintas Baru',
    expectedEpoch:e,requestId:'m113-teacher-update'})),'teachers',200);
  assert.equal(t1.id,T);
  assert.equal(t1.name,'M113 Guru Lintas Baru');
  assert.equal(await epoch(),++e);

  const t2=checkRecord(await run(request('teachers','status',t0.id,{
    isActive:false,expectedEpoch:e,requestId:'m113-teacher-status'})),'teachers',200);
  assert.equal(t2.isActive,false);
  assert.equal(t2.id,t0.id);
  assert.equal(await epoch(),++e);

  const s0=checkRecord(await run(request('subjects','create',null,{
    code:'M113 Mapel Baru',name:'M113 Pelajaran Baru',
    expectedEpoch:e,requestId:'m113-subject-create'})),'subjects',201);
  assert.equal(s0.code,'m113-mapel-baru');
  assert.equal(await epoch(),++e);

  const s1=checkRecord(await run(request('subjects','update',S,{
    code:'M113 Mapel Lintas',name:'M113 Mapel Lintas Siswa',
    expectedEpoch:e,requestId:'m113-subject-update'})),'subjects',200);
  assert.equal(s1.id,S);
  assert.equal(s1.name,'M113 Mapel Lintas Siswa');
  assert.equal(await epoch(),++e);

  const s2=checkRecord(await run(request('subjects','status',s0.id,{
    isActive:false,expectedEpoch:e,requestId:'m113-subject-status'})),'subjects',200);
  assert.equal(s2.isActive,false);
  assert.equal(await epoch(),++e);

  for(const id of [
    'm113-teacher-create','m113-teacher-update','m113-teacher-status',
    'm113-subject-create','m113-subject-update','m113-subject-status'
  ]){
    const x=await audits(id);
    assert.equal(x.status,200);
    assert.equal(x.body.length,1);
    assert.equal(x.body[0].actor_id,ADMIN);
  }
});

test('M-113 malformed or mismatched DB reply fails closed; source authenticity is enforced by SQL',async()=>{
  const e=await epoch();
  const req=request('teachers','status',T,{
    isActive:true,expectedEpoch:e,requestId:'m113-forged-record'});
  const row={id:T,code:'m113-guru-lintas',name:'M113 Guru Lintas Baru',
    isActive:true,createdAt:new Date().toISOString(),
    updatedAt:new Date().toISOString()};
  const baseReply={success:true,resource:'teacher',operation:'status',
    masterId:T,actorId:ADMIN,masterEpoch:e+1,
    affectedStudents:[],affectedMonths:[],masterRecord:row};
  for(const fake of [
    {...baseReply,masterRecord:{...row,id:S}},
    {...baseReply,masterRecord:{...row,isActive:false}},
    // A *different but valid* slug cannot be compared to request body on a
    // status-only operation. Only PostgreSQL's in-transaction SELECT can
    // attest the actual unchanged code/name. Here test malformed values.
    {...baseReply,masterRecord:{...row,code:'FAKE-other-code'}},
    {...baseReply,masterRecord:{...row,code:'invalid--slug'}},
    {...baseReply,masterRecord:{...row,name:'AB'}},
    {...baseReply,masterRecord:{...row,updatedAt:'not-a-date'}},
    {...baseReply,masterRecord:{...row,unknown:'attacker'}},
    {...baseReply,actorId:'47000000-0000-4000-8000-000000000002'},
    {...baseReply,masterEpoch:e+2},
  ]){
    const out=await run(req,async()=>fake);
    assert.equal(out.res.statusCode,503,JSON.stringify(out.res.body));
    assert.equal(out.count.transactions,1);
    assert.notEqual(out.res.body.success,true);
  }
  assert.equal(await epoch(),e);
  assert.equal((await audits('m113-forged-record')).body.length,0);
});

test('M-113 expired/stale role session and epoch CAS never mutate source or audit',async()=>{
  const e=await epoch();
  const goodReq=request('subjects','status',S,{
    isActive:true,expectedEpoch:e+9,requestId:'m113-stale-epoch'});
  const stale=await run(goodReq);
  assert.equal(stale.res.statusCode,409,JSON.stringify(stale.res.body));
  assert.equal(stale.res.body.error.code,'VERSION_CONFLICT');
  const invalid=req=>run(req);
  const old=await invalid(request('subjects','status',S,{
    isActive:true,expectedEpoch:e,requestId:'m113-old-role-session'},42));
  assert.equal(old.res.statusCode,401,JSON.stringify(old.res.body));
  assert.equal(old.count.transactions,0);
  assert.equal(await epoch(),e);
  assert.equal((await audits('m113-stale-epoch')).body.length,0);
  assert.equal((await audits('m113-old-role-session')).body.length,0);
  const anon=await rpc('m113_master_write_with_row',{
    p_session_digest:'0'.repeat(64),p_resource:'teacher',p_operation:'status',
    p_master_id:T,p_code:null,p_name:null,p_active:true,
    p_expected_epoch:e,p_request_id:'m113-anon-denied',p_hold_ms:0
  },{anonymous:true});
  assert.ok([401,403,404].includes(anon.status));
});

test('M-113 direct service_role master REST writes stay denied, no archive added',async()=>{
  for(const table of ['teachers','subjects']){
    const attempt=await api(table,{
      method:'POST',data:{code:'m113-direct',name:'M113 Direct Forbidden'}});
    assert.ok([401,403,404].includes(attempt.status),JSON.stringify(attempt));
  }
  const count=await api('student_report_draft_archives?select=id');
  assert.equal(count.status,200,JSON.stringify(count));
  assert.equal(count.body.length,13);
});
