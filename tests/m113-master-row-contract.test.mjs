// M-113 source-only safety, record reply adapter and Docker invariants.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {executeDormantStaffMasterMutation}
  from '../server/api/_lib/staffMasterTransactionBridge.js';
import {makeStaffSessionCsrfToken,STAFF_SESSION_COOKIE}
  from '../server/api/_lib/staffIndividualSession.js';
const read=p=>readFileSync(new URL(p,import.meta.url),'utf8');
const sql=read('./fixtures/m113-master-row-transaction.sql');
const bridge=read('../server/api/_lib/staffMasterTransactionBridge.js');
const http=read('./m113-master-row-transaction-postgrest.test.mjs');
const runner=read('../scripts/m077-local-postgrest-smoke.ps1');
const pkg=JSON.parse(read('../package.json'));
const gate=JSON.parse(read('./fixtures/m095-source-writer-cutover-gates.json'));
const rel=JSON.parse(read('./fixtures/m090-archive-security-release-gates.json'));
const docs=read('../docs/counselor-reports/m113-master-row-transaction.md');
const TOKEN=Buffer.alloc(32,46).toString('base64url');
const ORIGIN='https://jurnal.example',SECRET='J'.repeat(48);
const ACTOR='47000000-0000-4000-8000-000000000001';
const ID='10000000-0000-4000-8000-000000000071';
function request(){
  const x={url:'/api/admin/teachers/'+ID+'/status',method:'PATCH',
    headers:{cookie:STAFF_SESSION_COOKIE+'='+TOKEN,
      origin:ORIGIN,'sec-fetch-site':'same-origin',
      'content-type':'application/json'},
    body:{isActive:true,expectedEpoch:7,requestId:'m113-offline-status'}};
  x.headers['x-jg-staff-csrf']=makeStaffSessionCsrfToken(x,{secret:SECRET});
  return x;
}
function response(){
  const h=new Map();
  return {statusCode:200,body:null,headersSent:false,writableEnded:false,
    setHeader(k,v){h.set(k.toLowerCase(),v);},
    getHeader(k){return h.get(k.toLowerCase());},
    status(n){this.statusCode=n;return this;},
    json(x){this.body=x;this.headersSent=true;this.writableEnded=true;return this;}};
}
function reply(overrides={}){
  const row={id:ID,code:'m113-guru',name:'M113 Guru',
    isActive:true,createdAt:'2026-11-08T00:00:00+00:00',
    updatedAt:'2026-11-08T00:00:00+00:00'};
  return {success:true,resource:'teacher',operation:'status',
    masterId:ID,actorId:ACTOR,masterEpoch:8,
    affectedStudents:[],affectedMonths:[],masterRecord:row,
    ...overrides};
}
async function invoke(result,shape='record'){
  let calls=0;const res=response();
  await executeDormantStaffMasterMutation(request(),res,{
    enabled:true,responseShape:shape,
    expectedOrigin:ORIGIN,csrfSecret:SECRET,
    store:{async resolve(){return {staffId:ACTOR,role:'academic_admin'};}},
    rateLimiter:async()=>true,
    transactionalMaster:async()=>{calls++;return result;}
  });
  return {res,calls};
}

test('M-113 source-backed record adapter gives real admin teacher response shape',async()=>{
  const x=await invoke(reply());
  assert.equal(x.res.statusCode,200);
  assert.deepEqual(x.res.body.teacher,{
    id:ID,code:'m113-guru',name:'M113 Guru',isActive:true,
    createdAt:'2026-11-08T00:00:00+00:00',
    updatedAt:'2026-11-08T00:00:00+00:00'});
  assert.equal(x.res.body.success,true);
  assert.equal(x.res.body.source,'supabase');
  assert.equal(typeof x.res.body.databaseDurationMs,'number');
  assert.equal(x.calls,1);
  const minimal=await invoke(reply(),'minimal');
  assert.equal(minimal.res.statusCode,200);
  assert.deepEqual(minimal.res.body,{success:true,master:{
    id:ID,resource:'teacher',operation:'status',epoch:8}});
});

test('M-113 fabricated DB record and wrong actor or epoch fail closed',async()=>{
  const valid=reply();
  for(const bad of [
    reply({masterRecord:{...valid.masterRecord,id:
      '11000000-0000-4000-8000-000000000071'}}),
    reply({masterRecord:{...valid.masterRecord,isActive:false}}),
    reply({masterRecord:{...valid.masterRecord,updatedAt:'invalid'}}),
    reply({masterRecord:{...valid.masterRecord,code:'Uppercase-Code'}}),
    reply({masterRecord:{...valid.masterRecord,code:'two--hyphens'}}),
    reply({masterRecord:{...valid.masterRecord,name:'AB'}}),
    reply({masterRecord:{...valid.masterRecord,name:'Injected',actorId:ACTOR}}),
    reply({actorId:'47000000-0000-4000-8000-000000000002'}),
    reply({masterEpoch:9})
  ]){
    const x=await invoke(bad);
    assert.equal(x.res.statusCode,503,JSON.stringify(x.res.body));
    assert.notEqual(x.res.body.success,true);
  }
  const badMode=await invoke(reply(),'some-browser-mode');
  assert.equal(badMode.res.statusCode,503);
  assert.equal(badMode.calls,0);
});

test('M-113 guarded wrapper returns row inside single DB transaction with invoker privileges',()=>{
  assert.match(sql,/M-113 TEST-ONLY/);
  assert.match(sql,/NEVER DEPLOY to school Supabase/);
  assert.match(sql,/create function public\.m113_master_write_with_row/);
  assert.match(sql,/security invoker/);
  assert.match(sql,/v_result:=public\.m108_guarded_master_write/);
  assert.match(sql,/v_result \|\| jsonb_build_object\('masterRecord',v_row\)/);
  assert.match(sql,/M113_WRAPPER_MUST_BE_INVOKER/);
  assert.match(sql,/M113_DIRECT_DML_REOPENED/);
  assert.match(bridge,/responseShape='minimal'/);
  assert.match(bridge,/canonicalMasterRecord/);
  assert.match(http,/M113_DISPOSABLE_INTERNAL_DOCKER_ONLY/);
  assert.match(http,/m113-teacher-create/);
  assert.match(http,/m113-subject-status/);
  assert.equal((http.match(/^test\('/gm)||[]).length,4);
  const before=runner.indexOf('M-112 PASS:');
  const installed=runner.indexOf('tests/fixtures/m113-master-row-transaction.sql',before);
  const executed=runner.indexOf('tests/m113-master-row-transaction-postgrest.test.mjs',installed);
  assert.ok(before>=0&&installed>before&&executed>installed);
  assert.match(docs,/101\/101/);
  assert.ok(pkg.scripts['qa:offline'].includes(
    'tests/m113-master-row-contract.test.mjs'));
});

test('M-113 preserves live six routes, PDF/Excel, 10+14 release gates fail closed',()=>{
  for(const path of [
    '../server/api/admin/teachers.js','../server/api/admin/teachers/[id].js',
    '../server/api/admin/teachers/[id]/status.js',
    '../server/api/admin/subjects.js','../server/api/admin/subjects/[id].js',
    '../server/api/admin/subjects/[id]/status.js'
  ]){
    assert.doesNotMatch(read(path),/m113_|staffMasterTransactionBridge/);
  }
  assert.equal(gate.productionReady,false);
  assert.equal(gate.activateWriters,false);
  assert.ok(gate.surfaceGates.length===10&&gate.surfaceGates.every(g=>g.productionApproved===false));
  assert.equal(rel.productionReady,false);
  assert.equal(Object.values(rel.releaseGates).filter(x=>x===false).length,14);
  assert.match(docs,/Production tetap BLOCKED/);
  assert.match(docs,/131\/131/);
});
