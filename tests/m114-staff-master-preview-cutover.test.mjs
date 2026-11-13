// M-114 exercises the actual dormant-by-default preview route adapter.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {executePreviewStaffMasterMutation,staffMasterPreviewCutoverRequested}
  from '../server/api/_lib/staffMasterPreviewCutover.js';
import {STAFF_SESSION_COOKIE,makeStaffSessionCsrfToken,
  staffSessionDigestFromRequest} from '../server/api/_lib/staffIndividualSession.js';

const read=p=>readFileSync(new URL(p,import.meta.url),'utf8');
const ORIGIN='https://staff.jurnal.example';
const SECRET='P'.repeat(48);
const ACTOR='47000000-0000-4000-8000-000000000001';
const ID='10000000-0000-4000-8000-000000000071';
const TOKEN=Buffer.alloc(32,60).toString('base64url');
const env={
  JG_STAFF_MASTER_CUTOVER:'preview',VERCEL_ENV:'preview',
  SUPABASE_URL:'https://jbalmcdlclnipljkurpe.supabase.co',
  SUPABASE_SECRET_KEY:'sb_secret_'+ 'X'.repeat(36),
  JG_STAFF_MASTER_ORIGIN:ORIGIN,JG_STAFF_MASTER_CSRF_SECRET:SECRET,
};
function request(body={
  name:'Guru Baru',code:'Guru Baru',expectedEpoch:7,requestId:'m114-request'
},path='/api/admin/teachers'){
  const req={method:'POST',url:path,query:{},
    headers:{cookie:STAFF_SESSION_COOKIE+'='+TOKEN,origin:ORIGIN,
      'sec-fetch-site':'same-origin','content-type':'application/json'},
    body};
  req.headers['x-jg-staff-csrf']=makeStaffSessionCsrfToken(req,{secret:SECRET});
  return req;
}
function response(){
  const headers=new Map();
  return {statusCode:200,body:null,headersSent:false,writableEnded:false,
    setHeader(k,v){headers.set(k.toLowerCase(),v);},
    getHeader(k){return headers.get(k.toLowerCase());},
    status(v){this.statusCode=v;return this;},
    json(v){this.body=v;this.headersSent=true;this.writableEnded=true;return this;}};
}
const masterRow={
  id:ID,code:'guru-baru',name:'Guru Baru',isActive:true,
  createdAt:'2026-11-08T00:00:00+00:00',updatedAt:'2026-11-08T00:00:00+00:00',
};
function harness({
  envOverride={},role='academic_admin',failSession=false,failWrite=false,
  rate=true,reply=null,
}={}){
  const calls={session:0,write:0,rate:0},res=response();
  const rest=async(path,{body})=>{
    if(path==='rpc/m112_resolve_staff_session'){
      calls.session++;
      assert.deepEqual(JSON.parse(body),{
        p_digest:staffSessionDigestFromRequest(request())});
      return {status:failSession?503:200,ok:!failSession,
        json:async()=>({staffId:ACTOR,role})};
    }
    if(path==='rpc/m113_master_write_with_row'){
      calls.write++;
      const payload=JSON.parse(body);
      assert.equal(payload.p_session_digest,staffSessionDigestFromRequest(request()));
      assert.equal(payload.p_resource,'teacher');
      assert.equal(payload.p_operation,'create');
      assert.equal(payload.p_code,'guru-baru');
      assert.equal(payload.p_name,'Guru Baru');
      assert.equal(payload.p_expected_epoch,7);
      assert.equal(payload.p_request_id,'m114-request');
      assert.equal(payload.p_hold_ms,0);
      return {status:failWrite?503:200,ok:!failWrite,
        json:async()=>reply||{
          success:true,actorId:ACTOR,resource:'teacher',operation:'create',
          masterId:ID,masterEpoch:8,affectedStudents:[],affectedMonths:[],
          masterRecord:masterRow,
        }};
    }
    throw Error('M114_UNKNOWN_REST_PATH');
  };
  const limiter=async()=>{calls.rate++;return rate;};
  const run=async(req=request())=>{
    await executePreviewStaffMasterMutation(req,res,{
      env:{...env,...envOverride},rest,limiter});
    return res;
  };
  return {run,res,calls};
}

test('M-114 preview branch is absent by default; invalid and production modes fail before any DB access',async()=>{
  assert.equal(staffMasterPreviewCutoverRequested({}),false);
  assert.equal(staffMasterPreviewCutoverRequested({
    JG_STAFF_MASTER_CUTOVER:''}),false);
  assert.equal(staffMasterPreviewCutoverRequested({
    JG_STAFF_MASTER_CUTOVER:'invalid'}),true);
  for(const config of [
    {VERCEL_ENV:'production'},{VERCEL_ENV:'development'},
    {JG_STAFF_MASTER_CUTOVER:'incorrect'},
    {SUPABASE_URL:'https://production.example'},
    {SUPABASE_URL:'http://jbalmcdlclnipljkurpe.supabase.co'},
    {SUPABASE_SECRET_KEY:'sb_publishable_public'},
    {JG_STAFF_MASTER_CSRF_SECRET:'short'},
    {JG_STAFF_MASTER_ORIGIN:'http://staff.jurnal.example'},
  ]){
    const h=harness({envOverride:config}),result=await h.run();
    assert.equal(result.statusCode,503,JSON.stringify(config));
    assert.equal(result.body.error.code,'STAFF_MASTER_PREVIEW_NOT_READY');
    assert.deepEqual(h.calls,{session:0,write:0,rate:0});
  }
});

test('M-114 preview write really resolves staff then performs one private master transaction',async()=>{
  const h=harness(),r=await h.run();
  assert.equal(r.statusCode,201,JSON.stringify(r.body));
  assert.deepEqual(r.body.teacher,masterRow);
  assert.equal(r.body.source,'supabase');
  assert.deepEqual(h.calls,{session:1,write:1,rate:1});
});

test('M-114 forged origin, cookie, CSRF, untrusted body and ID mismatch fail closed',async()=>{
  for(const mutate of [
    req=>{req.headers.origin='https://evil.example';},
    req=>{req.headers['x-jg-staff-csrf']='forged';},
    req=>{req.headers.cookie='';},
    req=>{req.body.staffId=ACTOR;},
    req=>{req.query.id=ID;}, // POST has no resource id
  ]){
    const h=harness(),req=request();mutate(req);
    const r=await h.run(req);
    assert.ok([401,403,422,503].includes(r.statusCode),
      JSON.stringify(r.body));
    assert.equal(h.calls.write,0);
  }
});

test('M-114 DB outage, auditor and rate-limit degradation never write',async()=>{
  for(const setup of [
    {failSession:true},{role:'academic_auditor'},
    {rate:false},{failWrite:true},
  ]){
    const h=harness(setup),r=await h.run();
    assert.ok([403,503].includes(r.statusCode),JSON.stringify(r.body));
    assert.notEqual(r.body.success,true);
    if(setup.failSession||setup.role||setup.rate===false)
      assert.equal(h.calls.write,0);
  }
});

test('M-114 six active routes branch BEFORE shared login, are preview-gated and retain the legacy default',()=>{
  const routes=[
    '../server/api/admin/teachers.js',
    '../server/api/admin/teachers/[id].js',
    '../server/api/admin/teachers/[id]/status.js',
    '../server/api/admin/subjects.js',
    '../server/api/admin/subjects/[id].js',
    '../server/api/admin/subjects/[id]/status.js'
  ];
  for(const p of routes){
    const code=read(p);
    assert.match(code,/staffMasterPreviewCutoverRequested/);
    assert.match(code,/executePreviewStaffMasterMutation\(req, res\)/);
    assert.ok(code.indexOf('staffMasterPreviewCutoverRequested()')
      <code.indexOf('requireAdminSession(req, res)'));
    assert.match(code,/requireAdminSession/);
  }
  const adapter=read('../server/api/_lib/staffMasterPreviewCutover.js');
  assert.match(adapter,/env.VERCEL_ENV!=='preview'/);
  assert.match(adapter,/env.SUPABASE_URL!==PINNED_PREVIEW/);
  assert.match(adapter,/rpc\/m112_resolve_staff_session/);
  assert.match(adapter,/rpc\/m113_master_write_with_row/);
  assert.match(adapter,/responseShape:'record'/);
  const writer=JSON.parse(read('./fixtures/m095-source-writer-cutover-gates.json'));
  const archive=JSON.parse(read('./fixtures/m090-archive-security-release-gates.json'));
  assert.equal(writer.productionReady,false);
  assert.equal(writer.activateWriters,false);
  assert.ok(writer.surfaceGates.length===10);
  assert.ok(writer.surfaceGates.every(g=>g.productionApproved===false));
  assert.equal(archive.productionReady,false);
  assert.ok(Object.values(archive.releaseGates).filter(v=>v===false).length===14);
  const manifest=JSON.parse(read('../package.json'));
  assert.ok(manifest.scripts['qa:offline']
    .includes('tests/m114-staff-master-preview-cutover.test.mjs'));
});
