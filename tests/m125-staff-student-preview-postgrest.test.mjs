// M-125 Docker/PostgREST positive proof for real default-OFF student CREATE
// adapter. NEVER target school Supabase, hosted Preview or Production.
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {executePreviewStaffStudentMutation}
  from '../server/api/_lib/staffStudentPreviewCutover.js';
import {STAFF_SESSION_COOKIE,makeStaffSessionCsrfToken,
  staffSessionDigestFromRequest}
  from '../server/api/_lib/staffIndividualSession.js';

const base=process.env.JG_M077_TEST_BASE,secret=process.env.JG_M077_JWT_SECRET;
if(base!=='http://m077-rest:3001'||typeof secret!=='string'
  ||secret.length<32||process.env.SUPABASE_URL
  ||process.env.SUPABASE_SECRET_KEY||process.env.PGHOST||process.env.PGPASSWORD)
  throw Error('M125_DISPOSABLE_INTERNAL_DOCKER_ONLY');

const enc=x=>Buffer.from(JSON.stringify(x)).toString('base64url');
const now=Math.floor(Date.now()/1000);
const signed=enc({alg:'HS256',typ:'JWT'})+'.'+
  enc({role:'service_role',iat:now,exp:now+1800});
const jwt=signed+'.'+crypto.createHmac('sha256',secret)
  .update(signed).digest('base64url');
const ORIGIN='https://staff.jurnal.example',SECRET='T'.repeat(48);
const ACTOR='47000000-0000-4000-8000-000000000001';
const env={VERCEL_ENV:'preview',JG_STAFF_STUDENT_CUTOVER:'preview',
  JG_STAFF_OIDC_MODE:'preview',JG_STAFF_OIDC_APP_ORIGIN:ORIGIN,
  JG_STAFF_STUDENT_ORIGIN:ORIGIN,JG_STAFF_STUDENT_CSRF_SECRET:SECRET,
  SUPABASE_URL:'https://jbalmcdlclnipljkurpe.supabase.co',
  SUPABASE_SECRET_KEY:'sb_secret_'+'S'.repeat(40)};
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const token=n=>Buffer.alloc(32,n).toString('base64url');
function request(code='M125-HTTP-SD',n=46,bodyOverride={}){
  const req={url:'/api/admin/students',method:'POST',query:{},
    headers:{host:'staff.jurnal.example',origin:ORIGIN,
      'sec-fetch-site':'same-origin','x-jg-student-mode':'preview',
      'content-type':'application/json',
      cookie:STAFF_SESSION_COOKIE+'='+token(n)},
    body:{code,name:'M125 HTTP Student',level:'SD',category:'SD',
      displayAll:false,...bodyOverride}};
  req.headers['x-jg-staff-csrf']=makeStaffSessionCsrfToken(req,{secret:SECRET});
  return req;
}
function response(){
  const map=new Map();
  return {statusCode:200,body:null,headersSent:false,writableEnded:false,
    setHeader(k,v){map.set(k.toLowerCase(),v);},
    getHeader(k){return map.get(k.toLowerCase());},
    status(n){this.statusCode=n;return this;},
    json(x){this.body=x;this.headersSent=true;this.writableEnded=true;
      return this;}};
}
async function api(path,{method='GET',data,anonymous=false}={}){
  const out=await fetch(base+'/'+path,{
    method,redirect:'manual',signal:AbortSignal.timeout(20000),
    headers:{...(!anonymous?{Authorization:'Bearer '+jwt}:{}),
      ...(data!==undefined?{'Content-Type':'application/json'}:{}),
      Prefer:'return=representation'},
    ...(data!==undefined?{body:JSON.stringify(data)}:{})});
  const raw=await out.text();let body=null;
  try{body=raw?JSON.parse(raw):null;}catch{body=raw;}
  return {status:out.status,body};
}
const rpc=(name,data={},opts={})=>api('rpc/'+name,{method:'POST',data,...opts});
function harness({envOverride={},limiter=async()=>true,restOverride}={}){
  const paths=[];
  const rest=restOverride||(async (path,opts)=>{
    paths.push(path);
    const out=await api(path,{method:opts.method,data:JSON.parse(opts.body)});
    return {status:out.status,ok:out.status===200,json:async()=>out.body};
  });
  async function run(req=request()){
    const out=response();
    await executePreviewStaffStudentMutation(req,out,{
      env:{...env,...envOverride},rest,limiter,
    });
    return out;
  }
  return {run,paths};
}
const students=(code,category='SD')=>api('students?code=eq.'+code+
  '&category=eq.'+category+'&select=id,name,code,level,category,display_all,is_active');
const audits=code=>api('m124_student_create_audits?code=eq.'+code+
  '&select=request_id,actor_id,student_id,code,category');
const digest=n=>staffSessionDigestFromRequest(request('M125-TOKEN',n));
for(let i=0;i<75;i++){
  const r=await rpc('m125_student_create_with_row',{
    p_session_digest:'0'.repeat(64),p_code:'M125-PROBE',
    p_name:'M125 Probe',p_level:'SD',p_category:'SD',
    p_display_all:false,p_request_id:'m125-probe-denied',p_hold_ms:0,
  });
  if(r.status===200&&r.body?.code==='STAFF_CREATE_DENIED')break;
  if(i===74)throw Error('M125_SCHEMA_CACHE_NOT_READY '+JSON.stringify(r));
  await sleep(100);
}

test('M-125 real staff cookie + CSRF creates one source-backed student, gate and actor audit',async()=>{
  const h=harness(),out=await h.run();
  assert.equal(out.statusCode,201,JSON.stringify(out.body));
  assert.equal(out.body.success,true);
  assert.equal(out.body.source,'supabase');
  assert.deepEqual(h.paths,['rpc/m125_student_create_with_row']);
  assert.equal(out.getHeader('Cache-Control'),'no-store, private');
  assert.doesNotMatch(JSON.stringify(out.body),/actorId|masterEpoch|sessionDigest|gateRevision/);
  const row=out.body.student;
  assert.equal(row.code,'M125-HTTP-SD');
  assert.equal(row.name,'M125 HTTP Student');
  assert.equal(row.isActive,true);
  const stored=await students('M125-HTTP-SD');
  assert.equal(stored.status,200,JSON.stringify(stored));
  assert.equal(stored.body.length,1);
  assert.equal(stored.body[0].id,row.id);
  const aud=await audits('M125-HTTP-SD');
  assert.equal(aud.status,200);
  assert.equal(aud.body.length,1);
  assert.equal(aud.body[0].student_id,row.id);
  assert.equal(aud.body[0].actor_id,ACTOR);
  const gate=await api('m059_student_write_gates?student_id=eq.'+row.id+
    '&select=revision');
  assert.equal(gate.status,200);
  assert.deepEqual(gate.body,[{revision:0}]);
});

test('M-125 stale session, unknown scope and duplicate identity deny without new audit',async()=>{
  for(const [n,code,category,expected] of [
    [42,'M125-STALE','SD','STAFF_STUDENT_SCOPE_DENIED'],
    [45,'M125-AUDITOR','SD','STAFF_STUDENT_SCOPE_DENIED'],
    [47,'M125-NOGRANT','SMA','STAFF_STUDENT_SCOPE_DENIED'],
    [46,'M125-HTTP-SD','SD','STUDENT_DUPLICATE'],
  ]){
    const h=harness(),out=await h.run(request(code,n,{
      level:category==='SMA'?'SMA':'SD',category}));
    assert.equal(out.statusCode,expected==='STUDENT_DUPLICATE'?409:403,
      JSON.stringify(out.body));
    assert.equal(out.body.error.code,expected);
    assert.deepEqual(h.paths,['rpc/m125_student_create_with_row']);
  }
  assert.equal((await students('M125-STALE')).body.length,0);
  assert.equal((await students('M125-AUDITOR')).body.length,0);
  assert.equal((await students('M125-NOGRANT','SMA')).body.length,0);
  assert.equal((await audits('M125-HTTP-SD')).body.length,1);
});

test('M-125 same code in another permitted category returns distinct DB row',async()=>{
  const h=harness(),out=await h.run(request('M125-HTTP-SD',47,{
    category:'Independent',level:'SD',displayAll:true}));
  assert.equal(out.statusCode,201,JSON.stringify(out.body));
  assert.deepEqual(h.paths,['rpc/m125_student_create_with_row']);
  assert.equal(out.body.student.category,'Independent');
  assert.equal(out.body.student.displayAll,true);
  const other=await students('M125-HTTP-SD','Independent');
  const first=await students('M125-HTTP-SD','SD');
  assert.equal(other.body.length,1);
  assert.equal(first.body.length,1);
  assert.notEqual(other.body[0].id,first.body[0].id);
});

test('M-125 Preview rejects forged browser identity and unfinished GET/PATCH routes with zero RPC',async()=>{
  for(const mutator of [
    req=>{req.headers.origin='https://evil.example';},
    req=>{req.headers['x-jg-staff-csrf']='X'.repeat(43);},
    req=>{req.headers.cookie='';},
    req=>{req.body.actorId=ACTOR;},
    req=>{req.body.studentId='20000000-0000-4000-8000-000000000071';},
    req=>{req.body.code='bad lower';},
    req=>{req.method='GET';},
    req=>{req.method='PATCH';req.url='/api/admin/students/20000000-0000-4000-8000-000000000071';
      req.query={id:'20000000-0000-4000-8000-000000000071'};},
    req=>{req.method='PATCH';req.url='/api/admin/students/20000000-0000-4000-8000-000000000071/status';
      req.query={id:'20000000-0000-4000-8000-000000000071'};},
  ]){
    const h=harness(),req=request('M125-NEVER');
    mutator(req);const out=await h.run(req);
    assert.ok([401,403,415,422,503].includes(out.statusCode),
      JSON.stringify(out.body));
    assert.deepEqual(h.paths,[]);
  }
  const prod=harness({envOverride:{VERCEL_ENV:'production'}});
  assert.equal((await prod.run()).statusCode,503);
  assert.deepEqual(prod.paths,[]);
  const anon=await rpc('m125_student_create_with_row',{
    p_session_digest:digest(46),p_code:'M125-ANON',p_name:'M125 Anon',
    p_level:'SD',p_category:'SD',p_display_all:false,
    p_request_id:'m125-anon-denied',p_hold_ms:0,
  },{anonymous:true});
  assert.ok([401,403,404].includes(anon.status),JSON.stringify(anon));
});

test('M-125 actor audit collision rolls back student+gate; M-123 and M-122 baseline preserved',async()=>{
  const aud=(await audits('M125-HTTP-SD')).body;
  assert.equal(aud.length,2,'M125_EXPECT_TWO_CATEGORY_AUDITS');
  const collision=await rpc('m125_student_create_with_row',{
    p_session_digest:digest(47),p_code:'M125-ROLLBACK',
    p_name:'M125 Rollback',p_level:'SD',p_category:'SD',
    p_display_all:false,p_request_id:aud[0].request_id,p_hold_ms:0,
  });
  assert.ok([400,409].includes(collision.status),JSON.stringify(collision));
  assert.equal(collision.body?.code,'23505',JSON.stringify(collision));
  assert.equal((await students('M125-ROLLBACK')).body.length,0);
  const master=await rpc('m116_master_list_for_staff',{
    p_session_digest:digest(47),p_resource:'teacher',
  });
  assert.equal(master.status,200);
  assert.equal(master.body?.actorId,ACTOR);
  const archives=await api('student_report_draft_archives?select=id');
  assert.equal(archives.status,200);
  assert.equal(archives.body.length,13);
  const session=await rpc('m121_master_bootstrap_for_staff',{
    p_session_digest:digest(47),
  });
  assert.equal(session.status,200);
  assert.equal(session.body?.actorId,ACTOR);
});
