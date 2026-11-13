// M-112 behavioral offline guard + Docker source contract.
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {readFileSync} from 'node:fs';
import {executeDormantStaffMasterMutation} from '../server/api/_lib/staffMasterTransactionBridge.js';
import {STAFF_SESSION_COOKIE,makeStaffSessionCsrfToken}
  from '../server/api/_lib/staffIndividualSession.js';
const read=p=>readFileSync(new URL(p,import.meta.url),'utf8');
const ACTOR='47000000-0000-4000-8000-000000000001',ORIGIN='https://jurnal.example';
const SECRET='S'.repeat(48),TOKEN=Buffer.alloc(32,42).toString('base64url');
const UUID='10000000-0000-4000-8000-000000000071';
function req(overrides={}){
  const x={url:'/api/admin/teachers',method:'POST',headers:{
    cookie:STAFF_SESSION_COOKIE+'='+TOKEN,origin:ORIGIN,
    'sec-fetch-site':'same-origin','content-type':'application/json'},
    body:{name:'M112 Guru Aman',code:'M112-GURU',expectedEpoch:7,
      requestId:'m112-offline-create'}};
  x.headers['x-jg-staff-csrf']=makeStaffSessionCsrfToken(x,{secret:SECRET});
  return {...x,...overrides,headers:{...x.headers,...overrides.headers}};
}
function response(){
  const h=new Map();
  return {statusCode:200,body:null,headersSent:false,writableEnded:false,
    setHeader(k,v){h.set(k.toLowerCase(),v);},
    getHeader(k){return h.get(k.toLowerCase());},
    status(n){this.statusCode=n;return this;},
    json(x){this.body=x;this.headersSent=true;this.writableEnded=true;return this;}};
}
function result(overrides={}){
  return {success:true,resource:'teacher',operation:'create',
    masterId:UUID,actorId:ACTOR,masterEpoch:8,
    affectedStudents:[],affectedMonths:[],...overrides};
}
function harness({enabled=true,role='academic_admin',db=result(),rate=true}={}){
  const calls={store:[],txn:[],rate:0};
  const opts={enabled,store:{async resolve(hash){
    calls.store.push(hash);
    return role===null?null:{staffId:ACTOR,role};}},
    expectedOrigin:ORIGIN,csrfSecret:SECRET,
    rateLimiter:async()=>{calls.rate++;return rate;},
    transactionalMaster:async input=>{calls.txn.push(input);
      if(db instanceof Error)throw db;return db;}};
  return {calls,opts,async run(request=req(),options=opts){
    const res=response();await executeDormantStaffMasterMutation(request,res,options);
    return res;}};
}

test('M-112 disabled by default; no session or DB when not explicitly injected',async()=>{
  const h=harness();
  const r=await h.run(req(),{...h.opts,enabled:undefined});
  assert.equal(r.statusCode,503);
  assert.equal(r.body.error.code,'STAFF_MASTER_BRIDGE_DISABLED');
  assert.deepEqual(h.calls.store,[]);
  assert.deepEqual(h.calls.txn,[]);
});

test('M-112 valid cookie, origin, CSRF normalizes teacher and sends only locked transaction inputs',async()=>{
  const h=harness(),r=await h.run();
  assert.equal(r.statusCode,201,JSON.stringify(r.body));
  assert.deepEqual(r.body,{success:true,master:{
    id:UUID,resource:'teacher',operation:'create',epoch:8}});
  assert.match(h.calls.store[0],/^[a-f0-9]{64}$/);
  assert.equal(h.calls.txn.length,1);
  assert.deepEqual(h.calls.txn[0],{
    sessionDigest:h.calls.store[0],resource:'teacher',operation:'create',
    masterId:null,code:'m112-guru',name:'M112 Guru Aman',
    active:null,expectedEpoch:7,requestId:'m112-offline-create'});
  assert.ok(Object.isFrozen(h.calls.txn[0]));
  assert.equal(h.calls.rate,1);
});

test('M-112 forged browser fields, noncanonical route, origin, CSRF deny before mutation',async()=>{
  const base=req();
  const cases=[
    req({body:{...base.body,actorId:ACTOR}}),
    req({body:{...base.body,sessionDigest:'0'.repeat(64)}}),
    req({url:'/api/admin/teachers/../teachers'}),
    req({url:'/api/admin/teachers?operation=create'}),
    req({headers:{origin:'https://evil.example'}}),
    req({headers:{'x-jg-staff-csrf':'forged'}}),
    req({method:'GET'}),
    req({headers:{cookie:''}}),
  ];
  for(const entry of cases){
    const h=harness(),r=await h.run(entry);
    assert.ok([403,404,405,422].includes(r.statusCode),
      'M112_NEGATIVE_ACCEPTED '+JSON.stringify(r.body));
    assert.equal(h.calls.txn.length,0);
  }
});

test('M-112 role, stale epoch, forged DB result and missing dependencies fail closed',async()=>{
  for(const [config,status] of [
    [{role:null},401],[{role:'academic_auditor'},403],
    [{rate:false},503],[{db:{success:false,code:'VERSION_CONFLICT'}},409],
    [{db:{success:false,code:'STAFF_MASTER_DENIED'}},403],
    [{db:{success:false,code:'MASTER_DUPLICATE'}},409],
    [{db:result({actorId:'47000000-0000-4000-8000-000000000002'})},503],
    [{db:result({masterEpoch:9})},503],
    [{db:new Error('PRIVATE_DATABASE_SECRET')},503]
  ]){
    const h=harness(config),r=await h.run();
    assert.equal(r.statusCode,status,JSON.stringify({config,status,body:r.body}));
    assert.doesNotMatch(JSON.stringify(r.body),/PRIVATE_DATABASE_SECRET/);
  }
  const h=harness();
  const missing=await h.run(req(),{...h.opts,transactionalMaster:null});
  assert.equal(missing.statusCode,503);
  assert.equal(h.calls.txn.length,0);
});

test('M-112 test-only resolver and internal runner cannot activate active routes or release',()=>{
  const sql=read('./fixtures/m112-staff-master-cookie-bridge.sql');
  const http=read('./m112-staff-master-cookie-postgrest.test.mjs');
  const bridge=read('../server/api/_lib/staffMasterTransactionBridge.js');
  const runner=read('../scripts/m077-local-postgrest-smoke.ps1');
  const pkg=JSON.parse(read('../package.json'));
  const release=JSON.parse(read('./fixtures/m090-archive-security-release-gates.json'));
  const gates=JSON.parse(read('./fixtures/m095-source-writer-cutover-gates.json'));
  const documentation=read('../docs/counselor-reports/m112-staff-master-cookie-bridge.md');
  assert.match(sql,/NEVER DEPLOY to school or staging/);
  assert.match(sql,/set local role m108_master_owner/);
  assert.match(sql,/M112_RESOLVER_NOT_PRIVATE_OWNER/);
  assert.match(sql,/M112_DIRECT_MASTER_DML_REOPENED/);
  assert.match(sql,/t\.auth_epoch=s\.m047_auth_epoch/);
  assert.match(bridge,/enabled=false/);
  assert.doesNotMatch(bridge,/process\.env\.|from ['"]\.\/supabase\.js['"]/);
  assert.match(http,/M112_DISPOSABLE_INTERNAL_DOCKER_ONLY/);
  assert.match(http,/m112-downgrade-race/);
  assert.match(http,/m112-db-duplicate/);
  assert.equal((http.match(/^test\('/gm)||[]).length,4);
  assert.ok(runner.indexOf('M-111 PASS:')<runner.indexOf(
    'tests/fixtures/m112-staff-master-cookie-bridge.sql'));
  assert.match(runner,/docker cp \(Join-Path \$root 'server\/api\/_lib'\)/);
  assert.match(documentation,/Production tetap BLOCKED/);
  for(const file of [
    '../server/api/admin/teachers.js','../server/api/admin/teachers/[id].js',
    '../server/api/admin/teachers/[id]/status.js',
    '../server/api/admin/subjects.js','../server/api/admin/subjects/[id].js',
    '../server/api/admin/subjects/[id]/status.js'
  ]){
    assert.doesNotMatch(read(file),/staffMasterTransactionBridge|m112_/);
  }
  assert.equal(gates.productionReady,false);
  assert.equal(gates.surfaceGates.length,10);
  assert.ok(gates.surfaceGates.every(x=>x.productionApproved===false));
  assert.equal(release.productionReady,false);
  assert.equal(Object.values(release.releaseGates).filter(x=>x===false).length,14);
  assert.ok(pkg.scripts['qa:offline'].includes(
    'tests/m112-staff-master-bridge.test.mjs'));
});
