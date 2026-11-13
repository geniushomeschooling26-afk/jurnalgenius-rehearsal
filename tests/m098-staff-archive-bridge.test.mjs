import test from 'node:test';
import assert from 'node:assert/strict';
import {
  executeDormantStaffArchivePost,
} from '../server/api/_lib/staffArchiveTransactionBridge.js';
import {
  makeStaffSessionCsrfToken,staffSessionDigestFromRequest,
  STAFF_SESSION_COOKIE,
} from '../server/api/_lib/staffIndividualSession.js';
import {readFileSync} from 'node:fs';

const STAFF='47000000-0000-4000-8000-000000000001';
const STUDENT='20000000-0000-4000-8000-000000000071';
const ARCHIVE='51000000-0000-4000-8000-000000000098';
const AUDIT='52000000-0000-4000-8000-000000000098';
const HASH='c'.repeat(64);
const ORIGIN='https://jurnal.example';
const CSRF_SECRET='K'.repeat(48);
const TOKEN=Buffer.alloc(32,19).toString('base64url');
const cookie=STAFF_SESSION_COOKIE+'='+TOKEN;

function response(){
  const headers=new Map();
  return {
    statusCode:200,body:null,headersSent:false,writableEnded:false,
    setHeader(k,v){headers.set(k.toLowerCase(),v);},
    getHeader(k){return headers.get(k.toLowerCase());},
    status(n){this.statusCode=n;return this;},
    json(body){this.body=body;this.headersSent=true;this.writableEnded=true;return this;},
  };
}
function request(overrides={}){
  const req={
    url:'/api/admin/report-draft-archives',method:'POST',
    headers:{
      cookie,origin:ORIGIN,'sec-fetch-site':'same-origin',
      'content-type':'application/json',
    },
    body:{studentId:STUDENT,month:'2026-07',requestId:'m098-bridge-positive'},
  };
  req.headers['x-jg-staff-csrf']=makeStaffSessionCsrfToken(req,{
    secret:CSRF_SECRET,
  });
  return {
    ...req,...overrides,
    headers:{...req.headers,...overrides.headers},
  };
}
function successfulReply(overrides={}){
  return {
    success:true,status:'created',id:ARCHIVE,
    studentId:STUDENT,reportMonth:'2026-07-01',snapshotHash:HASH,
    actorId:STAFF,auditId:AUDIT,
    reportType:'internal_preview',finalized:false,issuable:false,
    ...overrides,
  };
}
function harness({
  enabled=true,role='academic_admin',resolveError=false,rateAllowed=true,
  txnReply=successfulReply(),txnError=false,
}={}){
  const calls={resolves:[],transactions:[],rates:[]};
  const store={
    async resolve(hash){
      calls.resolves.push(hash);
      if(resolveError)throw Error('STORE_FAILED_SECRET');
      return role===null?null:{staffId:STAFF,role};
    },
  };
  const opts={
    enabled,store,expectedOrigin:ORIGIN,csrfSecret:CSRF_SECRET,
    rateLimiter:async(req,res,opts)=>{
      calls.rates.push(opts);
      return rateAllowed;
    },
    transactionalArchive:async input=>{
      calls.transactions.push(input);
      if(txnError)throw Error('DATABASE_CONNECTION_SECRET');
      return txnReply;
    },
  };
  async function invoke(req=request(),options=opts){
    const res=response();
    await executeDormantStaffArchivePost(req,res,options);
    return res;
  }
  return {calls,opts,invoke};
}

test('M-098 disabled by default: never resolves cookie or calls database writer',async()=>{
  const h=harness();
  const res=await h.invoke(request(),{...h.opts,enabled:undefined});
  assert.equal(res.statusCode,503);
  assert.equal(res.body.error.code,'STAFF_ARCHIVE_BRIDGE_DISABLED');
  assert.equal(res.getHeader('Cache-Control'),'no-store, private');
  assert.equal(h.calls.resolves.length,0);
  assert.equal(h.calls.transactions.length,0);
});

test('M-098 valid cookie, origin, CSRF, staff role and limiter invoke exactly one transaction',async()=>{
  const h=harness();
  const req=request();
  const expectedDigest=staffSessionDigestFromRequest(req);
  assert.match(expectedDigest,/^[a-f0-9]{64}$/);
  const res=await h.invoke(req);
  assert.equal(res.statusCode,201);
  assert.deepEqual(res.body,{
    success:true,archive:{
      id:ARCHIVE,studentId:STUDENT,month:'2026-07',
      status:'draft',hash:HASH,reused:false,
    },
  });
  assert.deepEqual(h.calls.resolves,[expectedDigest]);
  assert.deepEqual(h.calls.transactions,[{
    sessionDigest:expectedDigest,studentId:STUDENT,
    reportMonth:'2026-07-01',requestId:'m098-bridge-positive',
  }]);
  assert.equal(Object.isFrozen(h.calls.transactions[0]),true);
  assert.equal(h.calls.rates.length,1);
  assert.equal(h.calls.rates[0].scope,'m048-staff-archives:POST');
});

test('M-098 refuses caller supplied identity, digest, snapshot and forged metadata',async()=>{
  for(const [field,value] of [
    ['staffId',STAFF],['role','academic_admin'],['sessionDigest','f'.repeat(64)],
    ['snapshot',{reportType:'internal_preview'}],
    ['warnings',[]],['hash',HASH],['actorId',STAFF],
  ]){
    const h=harness();
    const req=request({body:{...request().body,[field]:value}});
    const r=await h.invoke(req);
    assert.equal(r.statusCode,422,field);
    assert.equal(r.body.error.code,'STAFF_ARCHIVE_BODY_INVALID',field);
    assert.equal(h.calls.transactions.length,0,field);
  }
});

test('M-098 rejects missing and duplicate cookies, stale staff and auditor role',async()=>{
  const options=[
    // M-048 checks CSRF before session resolution; no/duplicate cookie
    // fails closed at the CSRF boundary with 403, not at auth with 401.
    {req:request({headers:{cookie:''}}),config:{} ,status:403},
    {req:request({headers:{cookie:cookie+'; '+cookie}}),config:{},status:403},
    {req:request(),config:{role:null},status:401},
    {req:request(),config:{role:'academic_auditor'},status:403},
  ];
  for(const entry of options){
    const h=harness(entry.config);
    const res=await h.invoke(entry.req);
    assert.equal(res.statusCode,entry.status,JSON.stringify(res.body));
    assert.equal(h.calls.transactions.length,0);
  }
});

test('M-098 rejects foreign origin, missing CSRF, bad route and GET',async()=>{
  const cases=[
    {req:request({headers:{origin:'https://foreign.example'}}),status:403},
    {req:request({headers:{'x-jg-staff-csrf':'fake'}}),status:403},
    {req:request({url:'/api/admin/report-draft-archives/../report-draft-archives'}),status:404},
    {req:request({method:'GET'}),status:405},
  ];
  for(const {req,status} of cases){
    const h=harness();
    const r=await h.invoke(req);
    assert.equal(r.statusCode,status,JSON.stringify(r.body));
    assert.equal(h.calls.transactions.length,0);
  }
});

test('M-098 missing transaction, down staff store or rate limiter fails closed',async()=>{
  const h=harness();
  const missing=await h.invoke(request(),{...h.opts,transactionalArchive:null});
  assert.equal(missing.statusCode,503);
  assert.equal(h.calls.resolves.length,0);
  for(const config of [{resolveError:true},{rateAllowed:false},{txnError:true}]){
    const t=harness(config);
    const r=await t.invoke();
    assert.equal(r.statusCode,503);
    assert.equal(r.body.success,false);
    assert.doesNotMatch(JSON.stringify(r.body),/STORE_FAILED_SECRET|DATABASE_CONNECTION_SECRET/);
  }
});

test('M-098 DB scope denial, stale source, malformed audit and wrong actor all fail closed',async()=>{
  const cases=[
    {reply:{success:false,code:'STAFF_SCOPE_DENIED'},status:403},
    {reply:{success:false,code:'SOURCE_CHANGED'},status:409},
    {reply:{success:false,code:'COUNSELOR_CHANGED'},status:409},
    {reply:{success:false,code:'UNEXPECTED_DB_EXCEPTION'},status:503},
    {reply:{success:false,code:'toString'},status:503},
    {reply:successfulReply({actorId:'47000000-0000-4000-8000-000000000002'}),status:503},
    {reply:successfulReply({auditId:null}),status:503},
    {reply:successfulReply({reportType:'final_report'}),status:503},
    {reply:successfulReply({issuable:true}),status:503},
    {reply:successfulReply({studentId:'20000000-0000-4000-8000-000000000072'}),status:503},
  ];
  for(const entry of cases){
    const h=harness({txnReply:entry.reply});
    const r=await h.invoke();
    assert.equal(r.statusCode,entry.status,JSON.stringify(entry.reply));
    assert.equal(r.body.success,false);
    assert.equal(h.calls.transactions.length,1);
  }
});

test('M-098 reused archive produces only one DB call and a draft-only response',async()=>{
  const h=harness({txnReply:successfulReply({status:'reused'})});
  const r=await h.invoke();
  assert.equal(r.statusCode,200);
  assert.equal(r.body.archive.reused,true);
  assert.equal(r.body.archive.status,'draft');
  assert.equal(r.body.archive.issuable,undefined);
  assert.equal(h.calls.transactions.length,1);
});

test('M-098 unmounted from all active archive and staff routes; no test SQL deployed',()=>{
  const read=path=>readFileSync(new URL(path,import.meta.url),'utf8');
  for(const route of [
    '../server/api/admin/report-draft-archives.js',
    '../server/api/_lib/studentReportDraftArchives.js',
    '../server/api/_lib/staffAcademicEndpointGuard.js',
    '../server/api/_lib/staffAcademicObjectScope.js',
  ]){
    assert.doesNotMatch(read(route),/staffArchiveTransactionBridge|executeDormantStaffArchivePost/);
  }
  const bridge=read('../server/api/_lib/staffArchiveTransactionBridge.js');
  assert.match(bridge,/enabled=false/);
  assert.doesNotMatch(bridge,/from ['"]\.\/supabase\.js['"]/);
  assert.doesNotMatch(bridge,/rpc\/m092|m096_guarded_student_rename/);
  assert.doesNotMatch(bridge,/process\.env\.|localhost:|m077-rest/);
  const release=JSON.parse(read('./fixtures/m090-archive-security-release-gates.json'));
  const cutover=JSON.parse(read('./fixtures/m095-source-writer-cutover-gates.json'));
  assert.equal(release.productionReady,false);
  assert.ok(Object.values(release.releaseGates).every(v=>v===false));
  assert.equal(cutover.productionReady,false);
  assert.ok(cutover.surfaceGates.every(v=>v.productionApproved===false));
});
