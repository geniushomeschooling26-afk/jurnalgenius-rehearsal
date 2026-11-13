// M-116 Preview master GET session isolation; never touches a school DB.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {executePreviewStaffMasterList}
  from '../server/api/_lib/staffMasterPreviewRead.js';
import {readPreviewMasterIfRequested}
  from '../src/features/admin/shared/staffMasterPreviewWrite.js';
import {STAFF_SESSION_COOKIE,staffSessionDigestFromRequest}
  from '../server/api/_lib/staffIndividualSession.js';
const read=p=>readFileSync(new URL(p,import.meta.url),'utf8');
const ORIGIN='https://staff.jurnal.example';
const SESSION=Buffer.alloc(32,83).toString('base64url');
const ID='10000000-0000-4000-8000-000000000071';
const SUBJECT='11000000-0000-4000-8000-000000000071';
const ACTOR='47000000-0000-4000-8000-000000000001';
const env={
  VERCEL_ENV:'preview',JG_STAFF_MASTER_CUTOVER:'preview',
  SUPABASE_URL:'https://jbalmcdlclnipljkurpe.supabase.co',
  SUPABASE_SECRET_KEY:'sb_secret_'+'X'.repeat(40),
  JG_STAFF_MASTER_ORIGIN:ORIGIN,
  JG_STAFF_MASTER_CSRF_SECRET:'V'.repeat(48),
};
const row=(id,code,name)=>({
  id,code,name,isActive:true,
  createdAt:'2026-11-08T01:00:00+00:00',
  updatedAt:'2026-11-08T02:00:00+00:00',
});
function req(path='/api/admin/teachers',extra={}){
  return {method:'GET',url:path,headers:{
    host:'staff.jurnal.example','sec-fetch-site':'same-origin',
    'x-jg-staff-mode':'preview',
    cookie:STAFF_SESSION_COOKIE+'='+SESSION,...extra,
  }};
}
function response(){
  const map=new Map();
  return {statusCode:200,body:null,headersSent:false,writableEnded:false,
    setHeader(k,v){map.set(k.toLowerCase(),v);},
    getHeader(k){return map.get(k.toLowerCase());},
    status(v){this.statusCode=v;return this;},
    json(v){this.body=v;this.headersSent=true;this.writableEnded=true;return this;}};
}
const dbReply=(resource,records)=>({
  success:true,resource,staffRole:'academic_admin',
  actorId:ACTOR,masterEpoch:12,records,
});
function harness({
  envOverride={},db=null,rate=true,http=200,body=null,
}={}){
  const calls={rpc:0,rate:0,inputs:[]};
  const rest=async(path,opts)=>{
    calls.rpc++;calls.inputs.push({path,opts});
    const data=JSON.parse(opts.body);
    assert.equal(path,'rpc/m116_master_list_for_staff');
    assert.deepEqual(Object.keys(data).sort(),
      ['p_resource','p_session_digest']);
    assert.equal(data.p_session_digest,
      staffSessionDigestFromRequest(req()));
    assert.equal(opts.method,'POST');
    return {status:http,ok:http===200,
      json:async()=>body??db??dbReply('teacher',
        [row(ID,'m116-guru','M116 Guru')])};
  };
  const limiter=async()=>{calls.rate++;return rate;};
  const run=async(request=req())=>{
    const res=response();
    await executePreviewStaffMasterList(request,res,{
      env:{...env,...envOverride},rest,limiter,
    });
    return res;
  };
  return {run,calls};
}

test('M-116 Preview GET cannot run in Production, disabled or mismatched config',async()=>{
  for(const conf of [
    {VERCEL_ENV:'production'},
    {VERCEL_ENV:'development'},
    {JG_STAFF_MASTER_CUTOVER:''},
    {JG_STAFF_MASTER_CUTOVER:'typo'},
    {SUPABASE_URL:'https://school.example'},
    {JG_STAFF_MASTER_CSRF_SECRET:'short'},
  ]){
    const h=harness({envOverride:conf}),r=await h.run();
    assert.equal(r.statusCode,503,JSON.stringify(r.body));
    assert.deepEqual(h.calls,{rpc:0,rate:0,inputs:[]});
  }
});

test('M-116 authorized teacher GET calls exactly one staff-scoped RPC and returns legacy DTO',async()=>{
  const data=dbReply('teacher',[
    row('10000000-0000-4000-8000-000000000072','zeta-guru','Zeta Guru'),
    row(ID,'alpha-guru','Alpha Guru'),
  ]);
  const h=harness({db:data}),r=await h.run();
  assert.equal(r.statusCode,200,JSON.stringify(r.body));
  assert.deepEqual(Object.keys(r.body).sort(),
    ['success','source','teachers','databaseDurationMs'].sort());
  assert.equal(r.body.source,'supabase');
  assert.deepEqual(r.body.teachers.map(x=>x.name),
    ['Alpha Guru','Zeta Guru']);
  assert.equal(h.calls.rpc,1);
  assert.equal(h.calls.rate,1);
  assert.equal(h.calls.inputs[0].opts.body.includes(SESSION),false);
  assert.equal(r.getHeader('Cache-Control'),'no-store, private');
});

test('M-116 scoped subject list is distinct and does not disclose teacher data',async()=>{
  const h=harness({db:dbReply('subject',[
    row(SUBJECT,'m116-mapel','M116 Mata Pelajaran')
  ])});
  const r=await h.run(req('/api/admin/subjects'));
  assert.equal(r.statusCode,200,JSON.stringify(r.body));
  assert.equal(r.body.subjects.length,1);
  assert.equal(r.body.subjects[0].id,SUBJECT);
  assert.equal(r.body.teachers,undefined);
  assert.equal(JSON.parse(h.calls.inputs[0].opts.body).p_resource,'subject');
});

test('M-116 GET rejects invalid host, site, route, mode and opaque cookie without RPC',async()=>{
  const cases=[
    req('/api/admin/teachers?select=*'),
    req('/api/admin/teachers',{host:'evil.example'}),
    req('/api/admin/teachers',{'sec-fetch-site':'cross-site'}),
    req('/api/admin/teachers',{origin:'https://evil.example'}),
    req('/api/admin/teachers',{'sec-fetch-mode':'navigate'}),
    req('/api/admin/teachers',{'x-jg-staff-mode':'typo'}),
    req('/api/admin/teachers',{cookie:''}),
    req('/api/admin/teachers',{cookie:STAFF_SESSION_COOKIE+'='+SESSION+'; '+
      STAFF_SESSION_COOKIE+'='+SESSION}),
    {...req(),method:'POST'},
  ];
  for(const x of cases){
    const h=harness(),r=await h.run(x);
    assert.ok([401,403,404,405].includes(r.statusCode),
      JSON.stringify(r.body));
    assert.deepEqual(h.calls,{rpc:0,rate:0,inputs:[]});
  }
});

test('M-116 DB and rate outages plus staff denied never emit a list',async()=>{
  for(const c of [
    {rate:false},{http:503},{http:403},
    {db:{success:false,code:'STAFF_MASTER_DENIED'}},
    {db:dbReply('teacher',null)},
    {db:dbReply('subject',[row(ID,'guru','Guru')])},
  ]){
    const h=harness(c),r=await h.run();
    assert.equal(r.statusCode,503,JSON.stringify(r.body));
    assert.notEqual(r.body.success,true);
    if(c.rate===false)assert.equal(h.calls.rpc,0);
  }
});

test('M-116 fails closed for duplicate and noncanonical source row or actor/epoch',async()=>{
  const ok=row(ID,'m116-guru','M116 Guru');
  for(const item of [
    dbReply('teacher',[ok,ok]),
    dbReply('teacher',[{...ok,code:'UPPER'}]),
    dbReply('teacher',[{...ok,name:'AB'}]),
    dbReply('teacher',[{...ok,updatedAt:'bad'}]),
    dbReply('teacher',[{...ok,untrusted:'x'}]),
    {...dbReply('teacher',[ok]),actorId:'bad-actor'},
    {...dbReply('teacher',[ok]),staffRole:'academic_auditor'},
    {...dbReply('teacher',[ok]),masterEpoch:7.5},
  ]){
    const h=harness({db:item}),r=await h.run();
    assert.equal(r.statusCode,503,JSON.stringify(r.body));
  }
});

test('M-116 UI Preview GET uses staff header; bad mode/status never falls back',async()=>{
  let count=0;
  const base='/api/admin/teachers';
  const no=await readPreviewMasterIfRequested(base,{
    env:{},fetchImpl:async()=>{throw Error('must not fetch');}});
  assert.equal(no,null);
  await assert.rejects(()=>readPreviewMasterIfRequested(base,{
    env:{VITE_JG_STAFF_MASTER_UI_MODE:'typo'},
    fetchImpl:async()=>{count++;throw Error('called');}
  }),e=>e.code==='STAFF_MASTER_UI_DISABLED');
  assert.equal(count,0);
  const requests=[];
  const result=await readPreviewMasterIfRequested(base,{
    env:{VITE_JG_STAFF_MASTER_UI_MODE:'preview'},
    fetchImpl:async(path,opts)=>{
      requests.push({path,opts});
      return {ok:true,status:200,json:async()=>({
        success:true,teachers:[row(ID,'m116-guru','M116 Guru')],
      })};
    },
    signal:{fake:true},
  });
  assert.equal(result.teachers.length,1);
  assert.equal(requests[0].path,base);
  assert.equal(requests[0].opts.headers['X-JG-Staff-Mode'],'preview');
  assert.equal(requests[0].opts.credentials,'same-origin');
  assert.equal(requests[0].opts.cache,'no-store');
  assert.deepEqual(requests[0].opts.signal,{fake:true});
  for(const status of [401,403,503]){
    await assert.rejects(()=>readPreviewMasterIfRequested(base,{
      env:{VITE_JG_STAFF_MASTER_UI_MODE:'preview'},
      fetchImpl:async()=>({ok:false,status,
        json:async()=>({success:false,error:{code:'STAFF_DENIED'}})})
    }),e=>e.status===status&&e.code==='STAFF_DENIED');
  }
});

test('M-116 both GET and six writes select staff branch before shared admin; release blocked',()=>{
  for(const resource of ['teachers','subjects']){
    const path='../server/api/admin/'+resource+'.js';
    const server=read(path);
    const ui=read('../src/features/admin/'+resource+
      '/admin'+(resource==='teachers'?'Teacher':'Subject')+'Api.js');
    assert.match(server,/executePreviewStaffMasterList\(req, res\)/);
    assert.match(server,/req\.method === 'GET'/);
    assert.ok(server.indexOf('executePreviewStaffMasterList(req, res)')
      <server.indexOf('requireAdminSession(req, res)'));
    assert.match(ui,/readPreviewMasterIfRequested/);
    assert.match(ui,/writePreviewMasterIfRequested/);
  }
  for(const suffix of [
    'teachers/[id].js','teachers/[id]/status.js',
    'subjects/[id].js','subjects/[id]/status.js'
  ]){
    const server=read('../server/api/admin/'+suffix);
    assert.match(server,/\['x-jg-staff-mode'\]!==undefined/);
    assert.match(server,/staffMasterPreviewCutoverRequested/);
  }
  const write=read('../src/features/admin/shared/staffMasterPreviewWrite.js');
  assert.match(write,/'X-JG-Staff-Mode':'preview'/);
  const server=read('../server/api/_lib/staffMasterPreviewRead.js');
  assert.match(server,/rpc\/m116_master_list_for_staff/);
  assert.doesNotMatch(server,/listAdminTeachers|listAdminSubjects|\.\/adminSession/);
  assert.match(server,/ONE transaction/);
  const gate=JSON.parse(read('./fixtures/m095-source-writer-cutover-gates.json'));
  const archive=JSON.parse(read('./fixtures/m090-archive-security-release-gates.json'));
  assert.equal(gate.productionReady,false);
  assert.equal(gate.activateWriters,false);
  assert.equal(gate.surfaceGates.filter(x=>x.productionApproved===false).length,10);
  assert.equal(Object.values(archive.releaseGates).filter(x=>x===false).length,14);
  assert.match(read('../docs/counselor-reports/m116-staff-master-scoped-read.md'),
    /Production tetap BLOCKED/);
  assert.ok(JSON.parse(read('../package.json')).scripts['qa:offline']
    .includes('tests/m116-staff-master-scoped-read.test.mjs'));
});
