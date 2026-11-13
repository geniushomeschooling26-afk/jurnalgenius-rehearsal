// M-142A actual PostgREST, disposable internal network only.
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {createAdminPasswordHash} from '../server/api/_lib/adminPassword.js';
const base=process.env.JG_M077_TEST_BASE,secret=process.env.JG_M077_JWT_SECRET;
if(base!=='http://m077-rest:3001'||typeof secret!=='string'||secret.length<32||process.env.SUPABASE_URL||process.env.SUPABASE_SECRET_KEY||process.env.PGHOST||process.env.PGPASSWORD)throw Error('M142_DISPOSABLE_INTERNAL_DOCKER_ONLY');
const enc=x=>Buffer.from(JSON.stringify(x)).toString('base64url');
function jwt(role){const now=Math.floor(Date.now()/1000),s=enc({alg:'HS256',typ:'JWT'})+'.'+enc({role,iat:now,exp:now+1800});return s+'.'+crypto.createHmac('sha256',secret).update(s).digest('base64url');}
async function rpc(name,p,role='service_role'){const r=await fetch(base+'/rpc/'+name,{method:'POST',headers:{Authorization:'Bearer '+jwt(role),'Content-Type':'application/json'},body:JSON.stringify(p),signal:AbortSignal.timeout(15000)});return {status:r.status,body:await r.json()};}
async function get(path){const r=await fetch(base+'/'+path,{headers:{Authorization:'Bearer '+jwt('service_role')}});assert.equal(r.status,200);return r.json();}
const teacher='10000000-0000-4000-8000-000000000142',digest=crypto.createHash('sha256').update('jurnalgenius:staff-session:v1:m142'+'Z'.repeat(39)).digest('hex'),hash=createAdminPasswordHash('M142-synthetic-password'),newHash=createAdminPasswordHash('M142-new-synthetic-password');
const pause=ms=>new Promise(r=>setTimeout(r,ms));
const args=(action,more={})=>({p_digest:digest,p_action:action,p_teacher:teacher,p_student:null,p_month:null,p_login:null,p_hash:null,p_enabled:null,p_expected:null,p_request:null,...more});
const admin=async(action,more={},role)=>rpc('m142_admin',args(action,more),role);
for(let i=0;i<100;i++){const r=await admin('read_account');if(r.status===200)break;if(i===99)throw Error('M142_SCHEMA_NOT_READY');await pause(100);}
const students=await get('students?code=eq.M136-OPEN&select=id');assert.equal(students.length,1);const student=students[0].id;
const before=await get('student_report_draft_archives?select=id,snapshot_hash&order=id');
test('M-142 raw browser RPC denied; wrong session or teacher scope denied; initial account absent',async()=>{
 for(const role of ['anon','authenticated'])assert.ok([401,403,404].includes((await admin('read_account',{},role)).status));
 assert.equal((await admin('read_account',{p_digest:crypto.createHash('sha256').update('m142-unissued').digest('hex')})).body.code,'ADMIN_SCOPE_DENIED');
 assert.equal((await admin('read_account',{p_teacher:'10000000-0000-4000-8000-000000000072'})).body.code,'ADMIN_SCOPE_DENIED');
 assert.deepEqual((await admin('read_account')).body,{success:true,teacherId:teacher,login:null,enabled:null,revision:-1});
});
test('M-142 provision disabled, status CAS, M-141 issue and reset revoke atomically',async()=>{
 const created=await admin('provision',{p_login:'m142.synthetic',p_hash:hash,p_expected:-1,p_request:'m142-provision-1'});assert.equal(created.body.success,true,JSON.stringify(created));assert.equal(created.body.enabled,false);
 const lookup=()=>rpc('m141_session',{p_action:'lookup',p_login:'m142.synthetic',p_hash:null,p_digest:null});
 assert.equal((await lookup()).body,null);
 const enabled=await admin('status',{p_enabled:true,p_expected:0,p_request:'m142-enable-1'});assert.equal(enabled.body.revision,1);
 assert.equal((await admin('status',{p_enabled:false,p_expected:0,p_request:'m142-stale-1'})).body.code,'STALE_REVISION');
 assert.equal((await lookup()).body.passwordHash,hash);
 const session=crypto.createHash('sha256').update('m142-counselor-reset-session').digest('hex');
 assert.equal((await rpc('m141_session',{p_action:'issue',p_login:'m142.synthetic',p_hash:hash,p_digest:session})).body.issued,true);
 const reset=await admin('reset',{p_hash:newHash,p_expected:1,p_request:'m142-reset-1'});assert.equal(reset.body.revision,2);
 assert.equal((await rpc('m141_read',{p_digest:session,p_action:'bootstrap',p_month:null,p_student:null,p_cursor:null})).body,null);
 assert.equal((await lookup()).body.passwordHash,newHash);
 const duplicate=await admin('status',{p_enabled:false,p_expected:2,p_request:'m142-reset-1'});assert.equal(duplicate.status,409);
 assert.equal((await admin('read_account')).body.revision,2);assert.equal((await lookup()).body.passwordHash,newHash);
});
test('M-142 exact student scope, grant CAS, M-141 scoped read and revocation; archives unchanged',async()=>{
 const g={p_student:student,p_month:'2027-03-01'};
 assert.equal((await admin('grant',{...g,p_student:'20000000-0000-4000-8000-000000000071',p_enabled:true,p_expected:-1,p_request:'m142-denied-grant'})).body.code,'ADMIN_SCOPE_DENIED');
 assert.equal((await admin('grant',{...g,p_enabled:true,p_expected:-1,p_request:'m142-grant-1'})).body.revision,0);
 const session=crypto.createHash('sha256').update('m142-counselor-grant-session').digest('hex');
 assert.equal((await rpc('m141_session',{p_action:'issue',p_login:'m142.synthetic',p_hash:newHash,p_digest:session})).body.issued,true);
 const list=()=>rpc('m141_read',{p_digest:session,p_action:'list',p_month:'2027-03-01',p_student:null,p_cursor:null});
 assert.equal((await list()).body.rows[0].studentId,student);
 assert.equal((await admin('grant',{...g,p_enabled:false,p_expected:0,p_request:'m142-revoke-1'})).body.revision,1);
 assert.deepEqual((await list()).body.rows,[]);
 const audit=await get('m142_counselor_admin_audits?select=*&order=request_id');assert.equal(audit.length,5);assert.ok(audit.every(x=>x.actor_id==='47000000-0000-4000-8000-000000000142'&&!('password_hash' in x)));
 assert.deepEqual(await get('student_report_draft_archives?select=id,snapshot_hash&order=id'),before);
});

test('M-142B actual scoped navigation and HTTP bootstrap/reads through private RPCs',async()=>{
 const {executeCounselorAdminM142}=await import('../server/api/_lib/counselorAdminM142.js');
 const {makeStaffSessionCsrfToken}=await import('../server/api/_lib/staffIndividualSession.js');
 const origin='https://m142.example',env={JG_COUNSELOR_ADMIN_MODE:'preview',JG_STAFF_OIDC_MODE:'preview',VERCEL_ENV:'preview',SUPABASE_URL:'https://jbalmcdlclnipljkurpe.supabase.co',SUPABASE_SECRET_KEY:'sb_secret_'+'X'.repeat(40),JG_COUNSELOR_ADMIN_CSRF_SECRET:'synthetic-only-'.repeat(4),JG_COUNSELOR_ADMIN_ORIGIN:origin,JG_STAFF_OIDC_APP_ORIGIN:origin};
 const rest=async(path,o)=>fetch(base+'/'+path,{method:o.method,headers:{Authorization:'Bearer '+jwt('service_role'),...o.headers},body:o.body,signal:AbortSignal.timeout(15000)});
 async function invoke(body){const q={method:body?'POST':'GET',url:'/api/admin/counselor-administration'+(body?'':'/bootstrap'),query:{},headers:{host:'m142.example',origin,'sec-fetch-site':'same-origin','x-jg-counselor-admin-mode':'preview',cookie:'__Host-jg_staff_session=m142'+'Z'.repeat(39)},...(body?{body}:{})};if(body)q.headers['content-type']='application/json';q.headers['x-jg-counselor-admin-csrf']=makeStaffSessionCsrfToken(q,{secret:'m142:'+env.JG_COUNSELOR_ADMIN_CSRF_SECRET});const h={};const r={statusCode:200,setHeader(k,v){h[k.toLowerCase()]=v;},getHeader(k){return h[k.toLowerCase()];},status(n){this.statusCode=n;return this;},json(b){this.body=b;return this;}};await executeCounselorAdminM142(q,r,{env,rest,limiter:async()=>true});return r;}
 assert.equal((await invoke(null)).statusCode,200);
 for(const role of ['anon','authenticated'])assert.ok([401,403,404].includes((await rpc('m142_admin_navigation',{p_digest:digest,p_action:'teachers',p_teacher:null,p_cursor:null},role)).status));
 const t=await invoke({action:'teachers',cursor:null});assert.equal(t.statusCode,200,JSON.stringify(t.body));assert.deepEqual(t.body.rows.map(x=>x.id),[teacher]);
 const s=await invoke({action:'students',teacherId:teacher,cursor:null});assert.equal(s.statusCode,200,JSON.stringify(s.body));assert.deepEqual(s.body.rows.map(x=>x.id),[student]);
 assert.equal((await invoke({action:'students',teacherId:'10000000-0000-4000-8000-000000000072',cursor:null})).statusCode,403);
 const account=await invoke({action:'read_account',teacherId:teacher});assert.equal(account.statusCode,200,JSON.stringify(account.body));assert.equal(account.body.revision,2);
 const result=await invoke({action:'grant',teacherId:teacher,studentId:student,month:'2027-03',enabled:true,expectedRevision:1});assert.equal(result.statusCode,200,JSON.stringify(result.body));assert.equal(result.body.revision,2);
 const stale=await invoke({action:'grant',teacherId:teacher,studentId:student,month:'2027-03',enabled:false,expectedRevision:1});assert.equal(stale.statusCode,409);
});

async function observeLock(name,state){
 for(let i=0;i<750;i++){if(state.done)throw Error('M142_REAL_LOCK_NOT_OBSERVED');const r=await rpc(name,{});if(r.status===200&&r.body===true)return;await pause(20);}
 throw Error('M142_REAL_LOCK_NOT_OBSERVED');
}
test('M-142B grant revoke waits for admitted scoped read and then removes access',async()=>{
 const session=crypto.createHash('sha256').update('m142-race-counselor-session').digest('hex');
 assert.equal((await rpc('m141_session',{p_action:'issue',p_login:'m142.synthetic',p_hash:newHash,p_digest:session})).body.issued,true);
 const state={done:false},pending=rpc('m142_test_hold_read',{p_digest:session}).finally(()=>{state.done=true;});
 await observeLock('m140_test_gate_held',state);const started=Date.now();
 const revoked=await admin('grant',{p_student:student,p_month:'2027-03-01',p_enabled:false,p_expected:2,p_request:'m142-race-revoke'});
 assert.equal(revoked.body.success,true,JSON.stringify(revoked));assert.ok(Date.now()-started>500);
 const admitted=await pending;assert.equal(admitted.body.rows[0].studentId,student);
 assert.deepEqual((await rpc('m141_read',{p_digest:session,p_action:'list',p_month:'2027-03-01',p_student:null,p_cursor:null})).body.rows,[]);
});
test('M-142B staff revocation waits for admitted administration read; replay and mutation denied',async()=>{
 const state={done:false},pending=rpc('m142_test_hold_admin',{p_digest:digest}).finally(()=>{state.done=true;});
 await observeLock('m142_test_admin_scope_held',state);const started=Date.now();
 const revoked=await rpc('m138_revoke_staff_session',{p_session_digest:digest});assert.equal(revoked.status,200);assert.equal(revoked.body,true);assert.ok(Date.now()-started>500);
 assert.equal((await pending).body.success,true);
 assert.equal((await admin('read_account')).body.code,'ADMIN_SCOPE_DENIED');
 assert.equal((await admin('status',{p_enabled:false,p_expected:2,p_request:'m142-replay'})).body.code,'ADMIN_SCOPE_DENIED');
 assert.deepEqual(await get('student_report_draft_archives?select=id,snapshot_hash&order=id'),before);
});
