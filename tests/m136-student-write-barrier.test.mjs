// M-136 actual consolidated router, synthetic transport only.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import handler from '../api/index.js';
import {studentWriteBarrierAllows} from '../server/api/_lib/studentWriteBarrierM136.js';
import {createAdminStudent,updateAdminStudent,setAdminStudentActive} from '../server/api/_lib/adminStudents.js';
import {createAdminSessionToken} from '../server/api/_lib/adminSession.js';
import {OPERATIONS,ENV,RATE,request,response,json} from './helpers/m135-student-rate-harness.mjs';
const ops=OPERATIONS.filter(o=>['create','update','status'].includes(o.name));
const enabled={...ENV,JG_STAFF_STUDENT_WRITE_BARRIER:'preview',ADMIN_SESSION_SECRET:'M136-synthetic-only-secret-'.repeat(2)};
const read=p=>readFileSync(new URL(p,import.meta.url),'utf8');
const previewKeys=Object.keys(ENV).filter(k=>k.startsWith('JG_STAFF_'));
async function dispatch(op,{config={},legacy=false,mutate,transport}={}){
  const env={...enabled,...config},saved=Object.fromEntries(Object.keys(env).map(k=>[k,process.env[k]]));
  const original=globalThis.fetch,calls=[],res=response();
  try{
    for(const [k,v] of Object.entries(env)){if(v===undefined)delete process.env[k];else process.env[k]=v;}
    globalThis.fetch=async(url,opts)=>{
      const path=new URL(url).pathname.slice('/rest/v1/'.length);
      calls.push(path);return transport?transport(path,opts):json({allowed:true});
    };
    const req=request(op);
    if(legacy){
      req.headers.cookie='jg_admin_session='+createAdminSessionToken();
      delete req.headers['x-jg-student-mode'];delete req.headers['x-jg-staff-csrf'];
    }
    req.query={...req.query,route:req.url.split('?')[0].slice(5)};
    mutate?.(req);
    await handler(req,res);
    return {res,calls};
  }finally{
    globalThis.fetch=original;
    for(const [k,v] of Object.entries(saved)){if(v===undefined)delete process.env[k];else process.env[k]=v;}
  }
}
test('M-136 all writes default deny even with a valid shared-admin cookie and all flags unset',async()=>{
  const config=Object.fromEntries([...previewKeys,'JG_STAFF_STUDENT_WRITE_BARRIER'].map(k=>[k,undefined]));
  assert.equal(studentWriteBarrierAllows({}),false);
  for(const op of ops){
    const {res,calls}=await dispatch(op,{config,legacy:true});
    assert.equal(res.statusCode,503);assert.equal(res.body.error.code,'STUDENT_WRITES_BLOCKED');
    assert.deepEqual(calls,[]);assert.equal(res.writes,1);
  }
});
test('M-136 independent maintenance/invalid/missing barrier overrides otherwise enabled Preview',async()=>{
  for(const mode of [undefined,'','maintenance','legacy','off','PREVIEW','preview '])
    for(const op of ops){
      const {res,calls}=await dispatch(op,{config:{JG_STAFF_STUDENT_WRITE_BARRIER:mode}});
      assert.equal(res.statusCode,503);assert.equal(res.body.error.code,'STUDENT_WRITES_BLOCKED');
      assert.deepEqual(calls,[]);
    }
});
test('M-136 partial rollback, inconsistent mode or Production cannot open writes',async()=>{
  for(const config of [{JG_STAFF_STUDENT_CUTOVER:undefined},{JG_STAFF_STUDENT_MUTATION_MODE:undefined},
    {JG_STAFF_OIDC_MODE:'off'},{VERCEL_ENV:'production'},{JG_STAFF_STUDENT_CUTOVER:'legacy'}])
    for(const op of ops){
      const {res,calls}=await dispatch(op,{config});
      assert.equal(res.statusCode,503);assert.deepEqual(calls,[]);
    }
});
test('M-136 explicit Preview reaches only scoped RPC after actual strict limiter; no legacy identity fallback',async()=>{
  for(const op of ops){
    const x=await dispatch(op,{transport:path=>path===RATE?json({allowed:true}):json({success:false,code:op.denial})});
    assert.deepEqual(x.calls,[RATE,op.source]);assert.equal(x.res.statusCode,403);
    const legacy=await dispatch(op,{legacy:true});
    assert.ok([401,403].includes(legacy.res.statusCode));assert.deepEqual(legacy.calls,[]);
    const forged=await dispatch(op,{mutate:r=>{r.headers['x-jg-staff-csrf']='X'.repeat(43);}});
    assert.equal(forged.res.statusCode,403);assert.deepEqual(forged.calls,[]);
    const alias=await dispatch(op,{mutate:r=>{r.url='/api/index?route='+r.query.route;}});
    assert.ok([403,503].includes(alias.res.statusCode));assert.deepEqual(alias.calls,[]);
  }
});
test('M-136 former legacy writer exports reject before any transport; legacy read-only path remains available',async()=>{
  const original=globalThis.fetch;let calls=0;
  try{
    globalThis.fetch=async()=>{calls++;throw Error('unexpected transport');};
    for(const fn of [createAdminStudent,updateAdminStudent,setAdminStudentActive])
      await assert.rejects(()=>fn(),e=>e.code==='STUDENT_WRITES_BLOCKED'&&e.status===503);
    assert.equal(calls,0);
  }finally{globalThis.fetch=original;}
  const list=OPERATIONS.find(o=>o.name==='list');
  const config=Object.fromEntries([...previewKeys,'JG_STAFF_STUDENT_WRITE_BARRIER'].map(k=>[k,undefined]));
  const x=await dispatch(list,{config,legacy:true,transport:path=>path===RATE?json({allowed:true}):json([])});
  assert.equal(x.res.statusCode,200);assert.equal(x.res.body.success,true);
  assert.equal(x.calls.length,2);assert.ok(x.calls[1].startsWith('students'));
  const closed=await dispatch(list,{config:{...config,JG_STAFF_STUDENT_WRITE_BARRIER:'maintenance'},legacy:true});
  assert.equal(closed.res.statusCode,503);assert.deepEqual(closed.calls,[]);
});
test('M-136 SQL closed by default and isolated from test controls, runner/release gate unchanged',()=>{
  const sql=read('./fixtures/m136-student-write-maintenance.sql');
  assert.ok(sql.includes('values(true,false)'));assert.ok(sql.includes('where singleton=true for share'));
  assert.match(sql,/before insert or update or delete or truncate/);
  assert.match(sql,/enable always trigger/);assert.match(sql,/nologin nosuperuser nobypassrls/);
  assert.doesNotMatch(sql,/m136_test_|pg_sleep|lock table/i);
  const runner=read('../scripts/m077-local-postgrest-smoke.ps1');
  assert.ok(runner.indexOf('M-135 PASS:')<runner.indexOf('M-136 PASS:'));
  assert.ok(runner.indexOf('M-136 PASS:')<runner.indexOf('M-122 PASS:'));
  const plan=JSON.parse(read('./fixtures/m132-staging-readiness-review.json'));
  assert.equal(plan.blockers.find(b=>b.id==='ROLLBACK_LEGACY_FALLTHROUGH').state,'source_remediated_hosted_pending');
  assert.equal(plan.stagingReady,false);assert.equal(plan.productionReady,false);
  assert.equal(JSON.parse(read('./fixtures/m095-source-writer-cutover-gates.json')).activateWriters,false);
});
