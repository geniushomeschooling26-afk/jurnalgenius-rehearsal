// M-100 executable integration: real M-098 dormant cookie+CSRF bridge
// -> PostgREST -> restricted M-099 private-schema transaction (Docker only).
// NEVER mount this as an HTTP route or connect to school Supabase.
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {executeDormantStaffArchivePost}
  from '../server/api/_lib/staffArchiveTransactionBridge.js';
import {makeStaffSessionCsrfToken,staffSessionDigestFromRequest,
  STAFF_SESSION_COOKIE} from '../server/api/_lib/staffIndividualSession.js';

const base=process.env.JG_M077_TEST_BASE;
const secret=process.env.JG_M077_JWT_SECRET;
if(base!=='http://m077-rest:3001'||!secret||secret.length<32||
  process.env.SUPABASE_URL||process.env.SUPABASE_SECRET_KEY||
  process.env.PGHOST||process.env.PGPASSWORD){
  throw Error('M100_DISPOSABLE_INTERNAL_DOCKER_ONLY');
}
const A='20000000-0000-4000-8000-000000000071';
const B='20000000-0000-4000-8000-000000000072';
const ACTOR='47000000-0000-4000-8000-000000000001';
const ORIGIN='https://jurnal.example';
const CSRF_SECRET='Q'.repeat(48);
const enc=x=>Buffer.from(JSON.stringify(x)).toString('base64url');
const now=Math.floor(Date.now()/1000);
const raw=enc({alg:'HS256',typ:'JWT'})+'.'+
  enc({role:'service_role',iat:now,exp:now+1800});
const jwt=raw+'.'+crypto.createHmac('sha256',secret)
  .update(raw).digest('base64url');
const token=(code)=>Buffer.alloc(32,code).toString('base64url');
const AUTH_TOKEN=token(33);
const RACE_TOKEN=token(34);
async function rpc(name,data={},anonymous=false){
  const response=await fetch(base+'/rpc/'+name,{
    method:'POST',redirect:'manual',signal:AbortSignal.timeout(15000),
    headers:{
      ...(!anonymous?{Authorization:'Bearer '+jwt}:{}),
      'Content-Type':'application/json',
    },
    body:JSON.stringify(data),
  });
  return {status:response.status,
    body:await response.json().catch(()=>null)};
}
const inspect=(student,month,requestId)=>rpc('m099_pilot_inspect',{
  p_student_id:student,p_month:month,p_request_id:requestId,
});
const store={
  async resolve(digest){
    const r=await rpc('m100_pilot_resolve_session',{
      p_session_digest:digest,
    });
    if(r.status!==200)throw Error('M100_PRIVATE_STAFF_RESOLVE_FAILED');
    return r.body;
  },
};
async function databaseArchive(params){
  const r=await rpc('m099_pilot_archive',{
    p_session_digest:params.sessionDigest,
    p_student_id:params.studentId,
    p_month:params.reportMonth,
    p_request_id:params.requestId,
    p_hold_ms:0,
  });
  if(r.status!==200)throw Error('M100_PRIVATE_ARCHIVE_TRANSACTION_FAILED');
  return r.body;
}
function request(code=33,overrides={}){
  const req={
    method:'POST',url:'/api/admin/report-draft-archives',
    headers:{cookie:STAFF_SESSION_COOKIE+'='+token(code),
      origin:ORIGIN,'sec-fetch-site':'same-origin',
      'content-type':'application/json'},
    body:{studentId:A,month:'2027-06',requestId:'m100-bridge-create'},
  };
  req.headers['x-jg-staff-csrf']=makeStaffSessionCsrfToken(req,{
    secret:CSRF_SECRET,
  });
  return {
    ...req,...overrides,
    headers:{...req.headers,...overrides.headers},
  };
}
function response(){
  const headers=new Map();
  return {
    statusCode:200,body:null,headersSent:false,writableEnded:false,
    setHeader(key,value){headers.set(key.toLowerCase(),value);},
    getHeader(key){return headers.get(key.toLowerCase());},
    status(n){this.statusCode=n;return this;},
    json(b){this.body=b;this.headersSent=true;
      this.writableEnded=true;return this;},
  };
}
async function bridge(req,txn=databaseArchive){
  const res=response(),calls={rate:0,transaction:0};
  await executeDormantStaffArchivePost(req,res,{
    enabled:true,store,expectedOrigin:ORIGIN,csrfSecret:CSRF_SECRET,
    rateLimiter:async()=>{calls.rate++;return true;},
    transactionalArchive:async params=>{
      calls.transaction++;
      return txn(params);
    },
  });
  return {res,calls};
}
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
for(let i=0;i<65;i++){
  const r=await rpc('m100_pilot_resolve_session',{
    p_session_digest:staffSessionDigestFromRequest(request()),
  });
  if(r.status===200&&r.body?.staffId===ACTOR)break;
  if(i===64)throw Error('M100_SCHEMA_CACHE_OR_COOKIE_SESSION_NOT_READY '+JSON.stringify(r));
  await sleep(100);
}

test('M-100 real cookie digest traverses M-098 guard and private M-099 creates/reuses audited draft',async()=>{
  assert.equal(AUTH_TOKEN,token(33));
  const req=request();
  const digest=staffSessionDigestFromRequest(req);
  assert.equal(digest,'037e5c7de2c0f38deb8b2ff0c8c20a4bc64a14f24ef1daa1baae6a375c487241');
  const pre=await inspect(A,'2027-06-01','m100-bridge-create');
  assert.equal(pre.status,200,JSON.stringify(pre));
  assert.equal(pre.body.archiveCount,0);
  const first=await bridge(req);
  assert.equal(first.res.statusCode,201,JSON.stringify(first.res.body));
  assert.equal(first.calls.transaction,1);
  assert.equal(first.calls.rate,1);
  assert.equal(first.res.body.success,true);
  assert.equal(first.res.body.archive.month,'2027-06');
  assert.equal(first.res.body.archive.status,'draft');
  assert.match(first.res.body.archive.hash,/^[a-f0-9]{64}$/);
  const saved=await inspect(A,'2027-06-01','m100-bridge-create');
  assert.equal(saved.status,200,JSON.stringify(saved));
  assert.equal(saved.body.archiveCount,1);
  assert.equal(saved.body.auditCount,1);
  assert.equal(saved.body.storedName,'M099_SYNTHETIC_STUDENT');
  assert.equal(saved.body.sourceName,'M099_SYNTHETIC_STUDENT');

  const reused=await bridge(request(33,{body:{
    studentId:A,month:'2027-06',requestId:'m100-bridge-reused',
  }}));
  assert.equal(reused.res.statusCode,200,JSON.stringify(reused.res.body));
  assert.equal(reused.res.body.archive.reused,true);
  assert.equal(reused.res.body.archive.id,first.res.body.archive.id);
  assert.equal(reused.res.body.archive.hash,first.res.body.archive.hash);
  const reuseAudit=await inspect(A,'2027-06-01','m100-bridge-reused');
  assert.equal(reuseAudit.body.archiveCount,1);
  assert.equal(reuseAudit.body.auditCount,1);
});

test('M-100 hostile origin, wrong CSRF and forged caller snapshot rejected before DB transaction',async()=>{
  const cases=[
    request(33,{headers:{origin:'https://attacker.example'}}),
    request(33,{headers:{'x-jg-staff-csrf':'forged'}}),
    request(33,{body:{studentId:A,month:'2027-07',
      requestId:'m100-injected',snapshot:{student:{name:'FORGED'}}}}),
    request(33,{body:{studentId:A,month:'2027-07',
      requestId:'m100-forged-actor',actorId:ACTOR}}),
  ];
  for(const req of cases){
    const result=await bridge(req);
    assert.equal(result.res.body.success,false);
    assert.ok([403,422].includes(result.res.statusCode),
      'M100_INVALID_CLIENT_REQUEST_ACCEPTED '+JSON.stringify(result.res.body));
    assert.equal(result.calls.transaction,0);
  }
  const check=await inspect(A,'2027-07-01','m100-injected');
  assert.equal(check.body.archiveCount,0);
  assert.equal(check.body.auditCount,0);
});

test('M-100 real private DB staff scope rejects wrong student; never inserts archive',async()=>{
  const req=request(33,{body:{studentId:B,month:'2027-08',
    requestId:'m100-student-out-of-scope'}});
  const out=await bridge(req);
  assert.equal(out.res.statusCode,403,JSON.stringify(out.res.body));
  assert.equal(out.res.body.error.code,'STAFF_SCOPE_DENIED');
  assert.equal(out.calls.transaction,1);
  const check=await inspect(B,'2027-08-01','m100-student-out-of-scope');
  assert.equal(check.body.archiveCount,0);
  assert.equal(check.body.auditCount,0);
});

test('M-100 revocation between preflight staff resolution and archive RPC fails closed',async()=>{
  const req=request(34,{body:{studentId:A,month:'2027-09',
    requestId:'m100-revoked-between-checks'}});
  const digest=staffSessionDigestFromRequest(req);
  assert.equal(digest,'4e01cb4c1260062c25fbfc217de3d8371ae9fd728c33ab02a15439268a609880');
  const before=await store.resolve(digest);
  assert.equal(before?.staffId,ACTOR);
  let revokeCount=0;
  const out=await bridge(req,async params=>{
    const revoked=await rpc('m099_pilot_revoke',{
      p_session_digest:params.sessionDigest,
    });
    assert.equal(revoked.status,200,JSON.stringify(revoked));
    assert.equal(revoked.body,true);
    revokeCount++;
    return databaseArchive(params);
  });
  assert.equal(revokeCount,1);
  assert.equal(out.calls.transaction,1);
  assert.equal(out.res.statusCode,403,JSON.stringify(out.res.body));
  assert.equal(out.res.body.error.code,'STAFF_SCOPE_DENIED');
  assert.equal(await store.resolve(digest),null);
  const check=await inspect(A,'2027-09-01','m100-revoked-between-checks');
  assert.equal(check.body.archiveCount,0);
  assert.equal(check.body.auditCount,0);
  const anonymous=await rpc('m100_pilot_resolve_session',{
    p_session_digest:staffSessionDigestFromRequest(request()),
  },true);
  assert.ok([401,403,404].includes(anonymous.status),
    'M100_ANONYMOUS_PRIVATE_RESOLVER_ALLOWED '+JSON.stringify(anonymous));
});
