// Real PostgreSQL/PostgREST. Only the internal disposable M-077 network.
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {executeCounselorLifecycleM141} from '../server/api/_lib/counselorLifecycleM141.js';
import {executeCounselorWriterM140,counselorWriteDigest,counselorWriteCsrf} from '../server/api/_lib/counselorWriterM140.js';
import {buildSubmittedCounselorQuery} from '../server/api/_lib/studentMonthlyPreview.js';
const base=process.env.JG_M077_TEST_BASE,secret=process.env.JG_M077_JWT_SECRET;
if(base!=='http://m077-rest:3001'||typeof secret!=='string'||secret.length<32||process.env.SUPABASE_URL||process.env.SUPABASE_SECRET_KEY||process.env.PGHOST||process.env.PGPASSWORD)throw Error('M141_DISPOSABLE_INTERNAL_DOCKER_ONLY');
const enc=x=>Buffer.from(JSON.stringify(x)).toString('base64url');
function jwt(role){const now=Math.floor(Date.now()/1000),s=enc({alg:'HS256',typ:'JWT'})+'.'+enc({role,iat:now,exp:now+1800});return s+'.'+crypto.createHmac('sha256',secret).update(s).digest('base64url');}
const service=jwt('service_role');
async function rest(path,o={},auth=service){return fetch(base+'/'+path,{method:o.method||'GET',signal:AbortSignal.timeout(15000),headers:{Authorization:'Bearer '+auth,...o.headers},...(o.body===undefined?{}:{body:o.body})});}
async function rpc(name,p,auth=service){const r=await rest('rpc/'+name,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(p)},auth);return {status:r.status,body:await r.json()};}
const pause=ms=>new Promise(r=>setTimeout(r,ms));
for(let i=0;i<100;i++){const r=await rpc('m141_session',{p_action:'lookup',p_login:'none',p_hash:null,p_digest:null});if(r.status===200)break;if(i===99)throw Error('M141_SCHEMA_NOT_READY');await pause(100);}
const origin='https://m141.example',env={JG_COUNSELOR_SESSION_MODE:'preview',JG_COUNSELOR_WRITE_MODE:'preview',VERCEL_ENV:'preview',SUPABASE_URL:'https://jbalmcdlclnipljkurpe.supabase.co',SUPABASE_SECRET_KEY:'sb_secret_'+'T'.repeat(40),JG_COUNSELOR_WRITE_ORIGIN:origin,JG_COUNSELOR_WRITE_CSRF_SECRET:'synthetic-only-141-'.repeat(3)};
function response(){const h={};return {statusCode:200,setHeader(k,v){h[k.toLowerCase()]=v;},getHeader(k){return h[k.toLowerCase()];},status(n){this.statusCode=n;return this;},json(b){this.body=b;return this;}};}
async function invoke(path,body,cookie='',method='POST',writer=false){const req={url:'/api/counselor/'+path,method,query:{},...(body===undefined?{}:{body}),headers:{host:'m141.example',origin,'sec-fetch-site':'same-origin','x-jg-counselor-mode':'preview',cookie,...(body===undefined?{}:{'content-type':'application/json'})}};
 if(cookie)req.headers['x-jg-counselor-csrf']=counselorWriteCsrf(req,env.JG_COUNSELOR_WRITE_CSRF_SECRET);
 if(writer&&path!=='reports')req.query={id:path.split('/')[1]};
 const res=response();await (writer?executeCounselorWriterM140:executeCounselorLifecycleM141)(req,res,{env,rest,limiter:async()=>true});return res;
}
async function login(){const r=await invoke('login',{login:'synthetic.counselor',password:'M141-only-synthetic-password'});assert.equal(r.statusCode,200,JSON.stringify(r.body));return r.getHeader('set-cookie').split(';')[0];}
async function control(p_kind,p_enabled=true){const r=await rpc('m141_test_control',{p_kind,p_enabled});assert.equal(r.status,200,JSON.stringify(r));assert.equal(r.body,true);}
async function rows(path){const r=await rest(path);assert.equal(r.status,200);return r.json();}
const beforeArchives=await rows('student_report_draft_archives?select=id,snapshot_hash&order=id');
const beforeReports=await rows('counselor_reports?select=*&order=id');
let cookie,A,report;
test('M-141 private credentials, browser RPC denial, invalid login and real opaque session issuance',async()=>{
 for(const role of ['anon','authenticated'])for(const [name,p] of [['m141_session',{p_action:'lookup',p_login:'synthetic.counselor',p_hash:null,p_digest:null}],['m141_read',{p_digest:'0'.repeat(64),p_action:'bootstrap',p_month:null,p_student:null,p_cursor:null}]])assert.ok([401,403,404].includes((await rpc(name,p,jwt(role))).status));
 const raw=await rest('accounts?select=*',{headers:{'Accept-Profile':'m140_counselor_private'}});assert.ok([401,403,404,406].includes(raw.status));
 const wrong=await invoke('login',{login:'synthetic.counselor',password:'wrong'});assert.equal(wrong.statusCode,401);
 cookie=await login();assert.equal((await invoke('bootstrap',undefined,cookie,'GET')).statusCode,200);
});
test('M-141 exact grant list/detail, M-140 create/edit/submit, CAS and automatic parent draft',async()=>{
 await rpc('m140_test_control',{p_kind:'barrier',p_enabled:true});
 const read=await invoke('scoped-read',{month:'2027-01',studentId:null,cursor:null},cookie);assert.equal(read.statusCode,200,JSON.stringify(read.body));assert.equal(read.body.rows.length,1);A=read.body.rows[0].studentId;
 const empty=await invoke('scoped-read',{month:'2027-02',studentId:null,cursor:null},cookie);assert.deepEqual(empty.body.rows,[]);
 const denied=await invoke('scoped-read',{month:'2027-01',studentId:'20000000-0000-4000-8000-000000000071',cursor:null},cookie);assert.equal(denied.statusCode,401);
 const created=await invoke('reports',{studentId:A,month:'2027-01',behaviorDescription:'M141 observation',followUpPlan:'M141 follow up'},cookie,'POST',true);assert.equal(created.statusCode,201,JSON.stringify(created.body));report=created.body.report;
 const edited=await invoke('reports/'+report.id,{expectedVersion:1,behaviorDescription:'M141 edited',followUpPlan:'M141 follow up'},cookie,'PATCH',true);assert.equal(edited.statusCode,200);report=edited.body.report;
 const stale=await invoke('reports/'+report.id,{expectedVersion:1,behaviorDescription:'stale',followUpPlan:'stale'},cookie,'PATCH',true);assert.equal(stale.statusCode,409);
 assert.deepEqual(await rows(buildSubmittedCounselorQuery(A,'2027-01')),[]);
 const submitted=await invoke('reports/'+report.id+'/submit',{expectedVersion:2},cookie,'POST',true);assert.equal(submitted.statusCode,200);report=submitted.body.report;
 assert.equal((await rows(buildSubmittedCounselorQuery(A,'2027-01'))).length,1);
 const detail=await invoke('scoped-read',{month:'2027-01',studentId:A,cursor:null},cookie);assert.equal(detail.body.rows[0].report.status,'submitted');assert.equal(detail.body.rows[0].report.version,3);
});
test('M-141 grant removal, expiry, account disable and teacher epoch revoke read and write sessions',async()=>{
 await control('grant',false);assert.deepEqual((await invoke('scoped-read',{month:'2027-01',studentId:null,cursor:null},cookie)).body.rows,[]);await control('grant',true);
 await control('expire');assert.equal((await invoke('bootstrap',undefined,cookie,'GET')).statusCode,401);cookie=await login();
 await control('account',false);assert.equal((await invoke('bootstrap',undefined,cookie,'GET')).statusCode,401);assert.equal((await invoke('reports',{studentId:A,month:'2027-01',behaviorDescription:'x',followUpPlan:'y'},cookie,'POST',true)).statusCode,403);
 await control('account',true);cookie=await login();await control('teacher',false);await control('teacher',true);
 assert.equal((await invoke('bootstrap',undefined,cookie,'GET')).statusCode,401);cookie=await login();
});
test('M-141 in-flight scoped read blocks revocation; logout replay denied and historical archives unchanged',async()=>{
 const digest=counselorWriteDigest({headers:{cookie}});let done=false;
 const pending=rpc('m141_test_hold_read',{p_digest:digest}).finally(()=>{done=true;});
 let observed=false;
 for(let i=0;i<100;i++){if(done)throw Error('M141_REAL_LOCK_NOT_OBSERVED');const r=await rpc('m140_test_gate_held',{});if(r.body===true){observed=true;break;}await pause(20);}
 assert.equal(observed,true,'M141_REAL_LOCK_NOT_OBSERVED');const started=Date.now();
 await control('account',false);assert.ok(Date.now()-started>500);assert.equal((await pending).status,200);assert.equal((await invoke('bootstrap',undefined,cookie,'GET')).statusCode,401);
 await control('account',true);cookie=await login();const old=cookie;
 assert.equal((await invoke('logout',{},cookie)).statusCode,200);assert.equal((await invoke('bootstrap',undefined,old,'GET')).statusCode,401);
 assert.equal((await invoke('reports',{studentId:A,month:'2027-01',behaviorDescription:'x',followUpPlan:'y'},old,'POST',true)).statusCode,403);
 assert.deepEqual(await rows('student_report_draft_archives?select=id,snapshot_hash&order=id'),beforeArchives);
 const after=await rows('counselor_reports?select=*&order=id');for(const old of beforeReports)assert.deepEqual(after.find(x=>x.id===old.id),old);
});
