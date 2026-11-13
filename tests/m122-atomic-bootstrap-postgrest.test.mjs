// M-122 actual PostgREST and PostgreSQL authorization + lock tests.
// ONLY mounted inside disposable M-077 internal Docker network.
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {executePreviewStaffMasterBootstrap}
  from '../server/api/_lib/staffMasterPreviewBootstrap.js';
import {STAFF_SESSION_COOKIE,staffSessionDigestFromRequest,
  makeStaffSessionCsrfToken} from '../server/api/_lib/staffIndividualSession.js';

const base=process.env.JG_M077_TEST_BASE;
const secret=process.env.JG_M077_JWT_SECRET;
if(base!=='http://m077-rest:3001'||typeof secret!=='string'
  ||secret.length<32||process.env.SUPABASE_URL
  ||process.env.SUPABASE_SECRET_KEY||process.env.PGHOST
  ||process.env.PGPASSWORD)
  throw Error('M122_DISPOSABLE_INTERNAL_DOCKER_ONLY');

const enc=x=>Buffer.from(JSON.stringify(x)).toString('base64url');
const now=Math.floor(Date.now()/1000);
const signed=enc({alg:'HS256',typ:'JWT'})+'.'+
  enc({role:'service_role',iat:now,exp:now+1800});
const jwt=signed+'.'+crypto.createHmac('sha256',secret)
  .update(signed).digest('base64url');
const ADMIN='47000000-0000-4000-8000-000000000001';
const origin='https://staff.jurnal.example',csrfSecret='S'.repeat(48);
const env={
  VERCEL_ENV:'preview',JG_STAFF_MASTER_CUTOVER:'preview',
  JG_STAFF_OIDC_MODE:'preview',JG_STAFF_MASTER_BOOTSTRAP_MODE:'atomic-preview',
  JG_STAFF_MASTER_ORIGIN:origin,JG_STAFF_OIDC_APP_ORIGIN:origin,
  JG_STAFF_MASTER_CSRF_SECRET:csrfSecret,
  // Explicitly synthetic config; REST implementation below never accesses it.
  SUPABASE_URL:'https://jbalmcdlclnipljkurpe.supabase.co',
  SUPABASE_SECRET_KEY:'sb_secret_'+'S'.repeat(40),
};
const sessionToken=n=>Buffer.alloc(32,n).toString('base64url');
function request(n=46){
  return {method:'GET',url:'/api/admin/staff-master-bootstrap',
    headers:{host:'staff.jurnal.example',
      'sec-fetch-site':'same-origin',
      cookie:STAFF_SESSION_COOKIE+'='+sessionToken(n)}};
}
function response(){
  const headers=new Map();
  return {statusCode:200,body:null,headersSent:false,writableEnded:false,
    setHeader(k,v){headers.set(k.toLowerCase(),v);},
    getHeader(k){return headers.get(k.toLowerCase());},
    status(code){this.statusCode=code;return this;},
    json(value){this.body=value;this.headersSent=true;this.writableEnded=true;
      return this;},
  };
}
async function api(path,{method='GET',data,anonymous=false}={}){
  const res=await fetch(base+'/'+path,{
    method,redirect:'manual',signal:AbortSignal.timeout(20000),
    headers:{...(!anonymous?{Authorization:'Bearer '+jwt}:{}),
      ...(data!==undefined?{'Content-Type':'application/json'}:{}),
      Prefer:'return=representation'},
    ...(data!==undefined?{body:JSON.stringify(data)}:{}),
  });
  const bodyText=await res.text();let body=null;
  try{body=bodyText?JSON.parse(bodyText):null;}catch{body=bodyText;}
  return {status:res.status,body};
}
const rpc=(name,data={},options={})=>api('rpc/'+name,{
  method:'POST',data,...options,
});
const bootstrapDigest=n=>staffSessionDigestFromRequest(request(n));
async function atomic(n=46){
  const out=await rpc('m121_master_bootstrap_for_staff',{
    p_session_digest:bootstrapDigest(n),
  });
  assert.equal(out.status,200,JSON.stringify(out));
  return out.body;
}
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function observeLock(probe,completed){
  for(let i=0;i<80;i++){
    const r=await rpc(probe);
    assert.equal(r.status,200,JSON.stringify(r));
    if(r.body===true)return;
    if(completed())break;
    await sleep(25);
  }
  throw Error('M122_ATOMIC_DB_LOCK_NOT_OBSERVED '+probe);
}
for(let attempt=0;attempt<75;attempt++){
  const probe=await rpc('m121_master_bootstrap_for_staff',{
    p_session_digest:bootstrapDigest(46),
  });
  if(probe.status===200&&probe.body?.actorId===ADMIN)break;
  if(attempt===74)
    throw Error('M122_POSTGREST_OR_SESSION_NOT_READY '+JSON.stringify(probe));
  await sleep(100);
}

test('M-122 real DB atomically validates staff/grants and supplies master epoch to HTTP bootstrap',async()=>{
  const before=await atomic(46);
  assert.equal(before.actorId,ADMIN);
  assert.equal(before.role,'academic_admin');
  assert.ok(Number.isSafeInteger(before.masterEpoch));
  const req=request(46),res=response(),calls=[];
  const rest=async(path,options)=>{
    calls.push(path);
    return fetch(base+'/'+path,{
      method:options.method,redirect:'manual',
      signal:AbortSignal.timeout(20000),
      headers:{Authorization:'Bearer '+jwt,
        'Content-Type':'application/json'},
      body:options.body,
    });
  };
  await executePreviewStaffMasterBootstrap(req,res,{
    env,rest,limiter:async(_req,_res,options)=>{
      assert.equal(options.failClosed,true);
      return true;
    },
  });
  assert.equal(res.statusCode,200,JSON.stringify(res.body));
  assert.deepEqual(calls,['rpc/m121_master_bootstrap_for_staff']);
  assert.deepEqual(res.body,{
    success:true,role:'academic_admin',expectedEpoch:before.masterEpoch,
    csrfToken:makeStaffSessionCsrfToken(req,{secret:csrfSecret}),
  });
  assert.doesNotMatch(JSON.stringify(res.body),/actorId|sessionDigest|staffId/);
});

test('M-122 missing, invalid and revoked sessions plus anon cannot call a privileged bootstrap',async()=>{
  for(const digest of ['not-a-digest','b'.repeat(64),'9'.repeat(64)]){
    const result=await rpc('m121_master_bootstrap_for_staff',{
      p_session_digest:digest,
    });
    assert.equal(result.status,200,JSON.stringify(result));
    assert.equal(result.body,null,JSON.stringify(result));
  }
  const anonymous=await rpc('m121_master_bootstrap_for_staff',{
    p_session_digest:bootstrapDigest(46),
  },{anonymous:true});
  assert.ok([401,403,404].includes(anonymous.status),
    JSON.stringify(anonymous));
  const privateTable=await api('m047_staff_sessions?select=session_digest');
  assert.ok([401,403,404].includes(privateTable.status),
    JSON.stringify(privateTable));
  const oldResolver=await api('m082_master_epoch',{
    method:'PATCH',data:{revision:999},
  });
  assert.ok([401,403,404].includes(oldResolver.status),
    JSON.stringify(oldResolver));
});

test('M-122 session revocation waits for locked atomic bootstrap then denies re-use',async()=>{
  let completed=false,revoked=false;
  const inflight=rpc('m122_test_hold_atomic_bootstrap',{
    p_session_digest:bootstrapDigest(46),p_hold_ms:1200,
  }).then(r=>{completed=true;return r;});
  await observeLock('m109_staff_lock_active',()=>completed);
  const revocation=rpc('m122_test_revoke_fixed_session')
    .then(r=>{revoked=true;return r;});
  await sleep(150);
  assert.equal(revoked,false,'M122_SESSION_REVOKE_BYPASSED_FOR_SHARE');
  const held=await inflight;
  assert.equal(held.status,200,JSON.stringify(held));
  assert.equal(held.body?.actorId,ADMIN,JSON.stringify(held));
  const done=await revocation;
  assert.equal(done.status,200,JSON.stringify(done));
  assert.equal(done.body,true,JSON.stringify(done));
  assert.equal(await atomic(46),null);
  assert.equal((await atomic(47))?.actorId,ADMIN);
});

test('M-122 global subject grant revocation waits for bootstrap and invalidates next request',async()=>{
  let completed=false,revoked=false;
  const inflight=rpc('m122_test_hold_atomic_bootstrap',{
    p_session_digest:bootstrapDigest(47),p_hold_ms:1200,
  }).then(r=>{completed=true;return r;});
  await observeLock('m108_master_grant_lock_active',()=>completed);
  const revocation=rpc('m108_test_revoke_control',{p_kind:'subject_grant'})
    .then(r=>{revoked=true;return r;});
  await sleep(150);
  assert.equal(revoked,false,'M122_GRANT_REVOKE_BYPASSED_FOR_SHARE');
  const held=await inflight;
  assert.equal(held.status,200,JSON.stringify(held));
  assert.equal(held.body?.actorId,ADMIN,JSON.stringify(held));
  const done=await revocation;
  assert.equal(done.status,200,JSON.stringify(done));
  assert.equal(done.body,true,JSON.stringify(done));
  assert.equal(await atomic(47),null);
});

test('M-122 denies bootstrap after grant removal; no synthetic archives or writers changed',async()=>{
  assert.equal(await atomic(47),null);
  const archives=await api('student_report_draft_archives?select=id');
  assert.equal(archives.status,200,JSON.stringify(archives));
  assert.equal(archives.body.length,13);
  for(const table of ['teachers','subjects']){
    const attempt=await api(table,{
      method:'POST',data:{code:'m122-direct',name:'M122 Forbidden'},
    });
    assert.ok([401,403,404].includes(attempt.status),JSON.stringify(attempt));
  }
});
