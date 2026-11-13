// M-129: real internal-only staff keyset list+CAS PostgREST tests.
// No school/hosted Supabase and no external PostgreSQL connection.
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {executePreviewStaffStudentM129List}
  from '../server/api/_lib/staffStudentListM129.js';
import {STAFF_SESSION_COOKIE,makeStaffSessionCsrfToken,
  staffSessionDigestFromRequest}
  from '../server/api/_lib/staffIndividualSession.js';

const base=process.env.JG_M077_TEST_BASE,secret=process.env.JG_M077_JWT_SECRET;
if(base!=='http://m077-rest:3001'||typeof secret!=='string'
  ||secret.length<32||process.env.SUPABASE_URL||process.env.SUPABASE_SECRET_KEY
  ||process.env.PGHOST||process.env.PGPASSWORD)
  throw Error('M129_DISPOSABLE_INTERNAL_DOCKER_ONLY');
const enc=x=>Buffer.from(JSON.stringify(x)).toString('base64url');
const now=Math.floor(Date.now()/1000);
const signed=enc({alg:'HS256',typ:'JWT'})+'.'+
  enc({role:'service_role',iat:now,exp:now+1800});
const jwt=signed+'.'+crypto.createHmac('sha256',secret)
  .update(signed).digest('base64url');
const A='20000000-0000-4000-8000-000000000071';
const B='20000000-0000-4000-8000-000000000072';
const ACTOR='47000000-0000-4000-8000-000000000001';
const ORIGIN='https://staff.jurnal.example',SECRET='P'.repeat(48);
const env={
  JG_STAFF_STUDENT_LIST_MODE:'preview',
  JG_STAFF_STUDENT_CUTOVER:'preview',VERCEL_ENV:'preview',
  JG_STAFF_OIDC_MODE:'preview',JG_STAFF_OIDC_APP_ORIGIN:ORIGIN,
  JG_STAFF_STUDENT_ORIGIN:ORIGIN,JG_STAFF_STUDENT_CSRF_SECRET:SECRET,
  SUPABASE_URL:'https://jbalmcdlclnipljkurpe.supabase.co',
  SUPABASE_SECRET_KEY:'sb_secret_'+'S'.repeat(40),
};
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const cookie=n=>STAFF_SESSION_COOKIE+'='+Buffer.alloc(32,n).toString('base64url');
const digest=n=>staffSessionDigestFromRequest({headers:{cookie:cookie(n)}});
async function api(path,{method='GET',data,anonymous=false}={}){
  const out=await fetch(base+'/'+path,{
    method,redirect:'manual',signal:AbortSignal.timeout(25000),
    headers:{...(!anonymous?{Authorization:'Bearer '+jwt}:{}),
      ...(data!==undefined?{'Content-Type':'application/json'}:{}),
      Prefer:'return=representation'},
    ...(data!==undefined?{body:JSON.stringify(data)}:{})});
  const raw=await out.text();let body=null;
  try{body=raw?JSON.parse(raw):null;}catch{body=raw;}
  return {status:out.status,body};
}
const rpc=(name,data={},options={})=>api('rpc/'+name,{method:'POST',data,...options});
const scoped=(n=46,size=50,cursor=null,hold=0)=>rpc('m129_scoped_student_list',{
  p_session_digest:digest(n),p_cursor:cursor,p_page_size:size,p_hold_ms:hold,
});
const detail=(id=A,n=46)=>rpc('m128_scoped_student_read',{
  p_session_digest:digest(n),p_student_id:id,p_hold_ms:0,
});
const status=(id,rev,value,requestId,n=46)=>rpc('m126_guarded_student_mutate',{
  p_session_digest:digest(n),p_student_id:id,p_action:'status',
  p_code:null,p_name:null,p_level:null,p_category:null,
  p_display_all:null,p_is_active:value,p_expected_revision:rev,
  p_request_id:requestId,p_hold_ms:0,
});
async function student(id){
  const out=await api('students?id=eq.'+id+
    '&select=id,code,name,level,category,display_all,is_active');
  assert.equal(out.status,200,JSON.stringify(out));
  assert.equal(out.body.length,1,JSON.stringify(out));
  return out.body[0];
}
async function gate(id){
  const out=await api('m059_student_write_gates?student_id=eq.'+id+'&select=revision');
  assert.equal(out.status,200,JSON.stringify(out));
  assert.equal(out.body.length,1,JSON.stringify(out));
  return out.body[0].revision;
}
async function audits(){
  const out=await api('m126_student_mutation_audits?select=request_id');
  assert.equal(out.status,200,JSON.stringify(out));
  return out.body.length;
}
function request(limit='50',cursor=null,n=46){
  const req={url:'/api/admin/students?limit='+limit+(cursor?'&cursor='+cursor:''),
    method:'GET',query:{limit,...(cursor?{cursor}:{})},
    headers:{host:'staff.jurnal.example',origin:ORIGIN,
      'sec-fetch-site':'same-origin','x-jg-student-mode':'preview',
      cookie:cookie(n)}};
  req.headers['x-jg-staff-csrf']=makeStaffSessionCsrfToken(req,{secret:SECRET});
  return req;
}
function response(){
  const headers=new Map();
  return {statusCode:200,body:null,headersSent:false,writableEnded:false,
    setHeader(k,v){headers.set(k.toLowerCase(),v);},
    getHeader(k){return headers.get(k.toLowerCase());},
    status(n){this.statusCode=n;return this;},
    json(x){this.body=x;this.headersSent=true;this.writableEnded=true;
      return this;}};
}
function harness({overrides={}}={}){
  const paths=[];
  const rest=async(path,opts)=>{
    paths.push(path);
    const out=await api(path,{method:opts.method,data:JSON.parse(opts.body)});
    return {status:out.status,ok:out.status===200,json:async()=>out.body};
  };
  async function run(req=request()){
    const out=response();
    await executePreviewStaffStudentM129List(req,out,{
      env:{...env,...overrides},rest,limiter:async()=>true,
    });
    return out;
  }
  return {run,paths};
}
for(let i=0;i<75;i++){
  const result=await scoped(42,1);
  if(result.status===200&&result.body?.code==='STAFF_SCOPE_DENIED')break;
  if(i===74)throw Error('M129_SCHEMA_CACHE_NOT_READY '+JSON.stringify(result));
  await sleep(100);
}

test('M-129 SQL RPC denies anonymous, stale session, invalid page and auditor',async()=>{
  const anon=await rpc('m129_scoped_student_list',{
    p_session_digest:digest(46),p_cursor:null,p_page_size:1,p_hold_ms:0,
  },{anonymous:true});
  assert.ok([401,403,404].includes(anon.status),JSON.stringify(anon));
  for(const n of [42,45]){
    const r=await scoped(n,50);
    assert.equal(r.status,200,JSON.stringify(r));
    assert.deepEqual(r.body,{success:false,code:'STAFF_SCOPE_DENIED'});
  }
  for(const size of [0,-1,51,1000]){
    const r=await scoped(46,size);
    assert.equal(r.status,200,JSON.stringify(r));
    assert.deepEqual(r.body,{success:false,code:'INVALID_INPUT'});
  }
  const invalid=await rpc('m129_scoped_student_list',{
    p_session_digest:'invalid',p_cursor:null,p_page_size:1,p_hold_ms:0,
  });
  assert.deepEqual(invalid.body,{success:false,code:'INVALID_INPUT'});
});
test('M-129 bounded page, keyset cursor and source CAS return only managed students',async()=>{
  const count=await audits();
  const h=harness(),out=await h.run(request('50'));
  assert.equal(out.statusCode,200,JSON.stringify(out.body));
  assert.equal(out.body.success,true);
  assert.deepEqual(h.paths,['rpc/m129_scoped_student_list']);
  assert.equal(out.getHeader('Cache-Control'),'no-store, private');
  const records=out.body.students;
  assert.ok(records.length>=2&&records.length<=50,JSON.stringify(records));
  const ids=records.map(r=>r.id);
  assert.deepEqual(ids,[...ids].sort());
  assert.ok(ids.includes(A)&&ids.includes(B),JSON.stringify(ids));
  for(const r of records){
    assert.equal(typeof r.expectedRevision,'number');
    assert.equal(r.expectedRevision,await gate(r.id));
    assert.equal(r.isActive,(await student(r.id)).is_active);
    assert.deepEqual(Object.keys(r).sort(),[
      'id','code','name','level','category','isActive','expectedRevision'].sort());
  }
  assert.equal(await audits(),count);
  const one=await h.run(request('1'));
  assert.equal(one.statusCode,200,JSON.stringify(one.body));
  assert.equal(one.body.students.length,1);
  assert.equal(one.body.students[0].id,ids[0]);
  assert.equal(one.body.hasMore,true);
  assert.equal(one.body.nextCursor,ids[0]);
  const two=await h.run(request('1',one.body.nextCursor));
  assert.equal(two.statusCode,200,JSON.stringify(two.body));
  assert.equal(two.body.students[0].id,ids[1]);
  assert.equal(two.body.nextCursor,ids.length>2?ids[1]:null);
  const terminal=await h.run(request('50',ids[ids.length-1]));
  assert.equal(terminal.statusCode,200,JSON.stringify(terminal.body));
  assert.deepEqual(terminal.body.students,[]);
  assert.equal(terminal.body.hasMore,false);
  assert.equal(terminal.body.nextCursor,null);
  assert.doesNotMatch(JSON.stringify(out.body),/actorId|masterEpoch|sessionDigest|totalCount|studentRecord/);
});
test('M-129 excludes temporarily downgraded synthetic B scope without raw scope DML',async()=>{
  // M-105 revoked service_role table SELECT/UPDATE; do NOT reopen it.
  const raw=await api('m049_staff_student_scopes?select=staff_id');
  assert.ok([401,403,404].includes(raw.status),JSON.stringify(raw));
  const fixed='m129_test_set_b_scope';
  const before=await harness().run(request('50'));
  assert.equal(before.statusCode,200);
  assert.equal(before.body.students.some(x=>x.id===B),true);
  try{
    const down=await rpc(fixed,{p_grant_kind:'read'});
    assert.equal(down.status,200,JSON.stringify(down));
    assert.equal(down.body,true);
    const h=harness(),listed=await h.run(request('50'));
    assert.equal(listed.statusCode,200,JSON.stringify(listed.body));
    assert.ok(listed.body.students.some(x=>x.id===A));
    assert.equal(listed.body.students.some(x=>x.id===B),false);
    const denied=await detail(B);
    assert.deepEqual(denied.body,{success:false,code:'STAFF_SCOPE_DENIED'});
  }finally{
    const restore=await rpc(fixed,{p_grant_kind:'manage'});
    assert.equal(restore.status,200,JSON.stringify(restore));
    assert.equal(restore.body,true);
  }
  const invalid=await rpc(fixed,{p_grant_kind:'admin'});
  assert.equal(invalid.status,200);
  assert.equal(invalid.body,false);
  const anon=await rpc(fixed,{p_grant_kind:'read'},{anonymous:true});
  assert.ok([401,403,404].includes(anon.status),JSON.stringify(anon));
  const again=await harness().run(request('50'));
  assert.equal(again.statusCode,200);
  assert.ok(again.body.students.some(x=>x.id===B));
});

test('M-129 read revision feeds M-126 CAS; stale list revisions deny without extra write',async()=>{
  const h=harness();
  const before=await h.run(request('50'));
  assert.equal(before.statusCode,200);
  const item=before.body.students.find(x=>x.id===A);
  assert.ok(item,JSON.stringify(before.body));
  const previous=await student(A);
  assert.equal(item.expectedRevision,await gate(A));
  const count=await audits();
  const changed=await status(A,item.expectedRevision,!previous.is_active,
    'm129-list-cas-status');
  assert.equal(changed.status,200,JSON.stringify(changed));
  assert.equal(changed.body?.success,true,JSON.stringify(changed));
  assert.equal(changed.body.gateRevision,item.expectedRevision+1);
  const stale=await status(A,item.expectedRevision,previous.is_active,
    'm129-stale-list-cas');
  assert.equal(stale.status,200,JSON.stringify(stale));
  assert.deepEqual(stale.body,{success:false,code:'STALE_REVISION'});
  const refreshed=await h.run(request('50'));
  const updated=refreshed.body.students.find(x=>x.id===A);
  assert.equal(updated.isActive,!previous.is_active);
  assert.equal(updated.expectedRevision,item.expectedRevision+1);
  const detailRow=await detail(A);
  assert.equal(detailRow.body?.gateRevision,item.expectedRevision+1);
  assert.equal(await audits(),count+1);
});
test('M-129 observed scoped list lock blocks A writer while independent B proceeds',async()=>{
  const beforeA=await student(A),beforeB=await student(B);
  const revA=await gate(A),revB=await gate(B);
  let readerDone=false,writerDone=false,otherDone=false;
  const reader=scoped(46,1,null,1300).then(v=>{readerDone=true;return v;});
  let observed=false;
  for(let i=0;i<90;i++){
    const p=await rpc('m128_gate_read_lock_active');
    if(p.status===200&&p.body===true){observed=true;break;}
    if(readerDone)break;
    await sleep(20);
  }
  assert.equal(observed,true,'M129_SCOPE_GATE_SHARE_LOCK_NOT_OBSERVED');
  const writer=status(A,revA,!beforeA.is_active,'m129-after-held-list')
    .then(v=>{writerDone=true;return v;});
  const unrelated=status(B,revB,!beforeB.is_active,'m129-independent-b',47)
    .then(v=>{otherDone=true;return v;});
  await sleep(160);
  assert.equal(readerDone,false,'M129_HELD_LIST_RELEASED_TOO_EARLY');
  assert.equal(writerDone,false,'M129_SAME_STUDENT_WRITE_BYPASSED_LIST_LOCK');
  const b=await unrelated;
  assert.equal(b.status,200,JSON.stringify(b));
  assert.equal(b.body?.success,true,JSON.stringify(b));
  const locked=await reader,changed=await writer;
  assert.equal(locked.status,200,JSON.stringify(locked));
  assert.equal(locked.body?.success,true,JSON.stringify(locked));
  assert.equal(locked.body.records[0].id,A);
  assert.equal(locked.body.records[0].expectedRevision,revA);
  assert.equal(changed.status,200,JSON.stringify(changed));
  assert.equal(changed.body?.success,true,JSON.stringify(changed));
  assert.equal(changed.body.gateRevision,revA+1);
  assert.equal(await gate(A),revA+1);
  assert.equal(await gate(B),revB+1);
  assert.equal(otherDone,true);
  const archive=await api('student_report_draft_archives?select=id');
  assert.equal(archive.status,200);
  assert.equal(archive.body.length,13);
});
