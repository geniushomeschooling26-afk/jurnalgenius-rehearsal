import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';
import {executeCounselorAdminM142} from '../server/api/_lib/counselorAdminM142.js';
import {makeStaffSessionCsrfToken,staffSessionDigestFromRequest} from '../server/api/_lib/staffIndividualSession.js';
import {createCounselorAdminApi} from '../src/features/admin/counselors/counselorAdminApi.js';
import {verifyAdminPassword} from '../server/api/_lib/adminPassword.js';
import {resolveApiRoute} from '../server/api/router.js';
const origin='https://m142.example',teacher='10000000-0000-4000-8000-000000000142',student='20000000-0000-4000-8000-000000000142';
const env={JG_COUNSELOR_ADMIN_MODE:'preview',JG_STAFF_OIDC_MODE:'preview',VERCEL_ENV:'preview',SUPABASE_URL:'https://jbalmcdlclnipljkurpe.supabase.co',SUPABASE_SECRET_KEY:'sb_secret_'+'X'.repeat(40),JG_COUNSELOR_ADMIN_CSRF_SECRET:'synthetic-only-'.repeat(4),JG_COUNSELOR_ADMIN_ORIGIN:origin,JG_STAFF_OIDC_APP_ORIGIN:origin};
function response(){const h={};return {statusCode:200,setHeader(k,v){h[k.toLowerCase()]=v;},getHeader(k){return h[k.toLowerCase()];},status(n){this.statusCode=n;return this;},json(b){this.body=b;return this;}};}
function req(body){const q={method:body?'POST':'GET',url:'/api/admin/counselor-administration'+(body?'':'/bootstrap'),query:{},headers:{host:'m142.example',origin,'sec-fetch-site':'same-origin','x-jg-counselor-admin-mode':'preview',cookie:'__Host-jg_staff_session=m142'+'Z'.repeat(39)},...(body?{body}:{})};if(body)q.headers['content-type']='application/json';q.headers['x-jg-counselor-admin-csrf']=makeStaffSessionCsrfToken(q,{secret:'m142:'+env.JG_COUNSELOR_ADMIN_CSRF_SECRET});return q;}
async function invoke(body,{change,config=env,reply=null,limiter=async()=>true}={}){const q=req(body),r=response(),calls=[];change?.(q);await executeCounselorAdminM142(q,r,{env:config,limiter,rest:async(path,o)=>{const p=JSON.parse(o.body);calls.push({path,p});return {status:200,ok:true,json:async()=>typeof reply==='function'?reply(p):reply};}});return {q,r,calls};}
test('M-142B default OFF, exact router, same-origin, staff cookie and purpose-bound CSRF',async()=>{
 assert.ok(resolveApiRoute('admin/counselor-administration')?.handler);assert.ok(resolveApiRoute('admin/counselor-administration/bootstrap')?.handler);
 for(const config of [{},{...env,VERCEL_ENV:'production'},{...env,JG_COUNSELOR_ADMIN_ORIGIN:'https://other.example'}]){const x=await invoke(null,{config});assert.equal(x.r.statusCode,503);assert.equal(x.calls.length,0);}
 const b={action:'read_account',teacherId:teacher};
 for(const [change,status] of [[q=>q.url+='?x=1',403],[q=>q.headers.origin='https://evil.example',403],[q=>q.headers.cookie='__Host-jg_counselor_write_session='+'Z'.repeat(43),401],[q=>q.headers['x-jg-counselor-admin-csrf']=makeStaffSessionCsrfToken(q,{secret:env.JG_COUNSELOR_ADMIN_CSRF_SECRET}),403],[q=>q.body.actorId=teacher,422]]){
  const x=await invoke({...b},{change});assert.equal(x.r.statusCode,status);assert.equal(x.calls.length,0);}
});
test('M-142B source-validated bootstrap, strict limiter, scoped navigation and DTO rejection',async()=>{
 const x=await invoke(null,{reply:{success:true,role:'academic_admin'}});assert.equal(x.r.statusCode,200);assert.match(x.r.body.csrfToken,/^[A-Za-z0-9_-]{43}$/);
 assert.equal((await invoke(null,{reply:{success:false,code:'ADMIN_SCOPE_DENIED'}})).r.statusCode,403);
 for(const limiter of [async()=>false,async()=>undefined,async()=>{throw Error('unavailable');},async(_q,r)=>{r.setHeader('X-RateLimit-Degraded','1');return true;}]){const y=await invoke(null,{limiter});assert.equal(y.r.statusCode,503);assert.equal(y.calls.length,0);}
 const b={action:'students',teacherId:teacher,cursor:null},rows=[{id:student,name:'Synthetic',active:true}];
 const y=await invoke(b,{reply:{success:true,rows,nextCursor:null}});assert.equal(y.r.statusCode,200);assert.equal(y.calls[0].p.p_digest,staffSessionDigestFromRequest(y.q));assert.equal(y.calls[0].p.p_teacher,teacher);
 assert.equal((await invoke(b,{reply:{success:true,rows:[{...rows[0],passwordHash:'leak'}],nextCursor:null}})).r.statusCode,503);
});
test('M-142B asynchronous password hash, exact revision, no secret in response, conflict no retry',async()=>{
 const b={action:'provision',teacherId:teacher,login:'m142.test',password:'synthetic-password',expectedRevision:-1};
 const x=await invoke(b,{reply:{success:true,teacherId:teacher,enabled:false,revision:0}});
 assert.equal(x.r.statusCode,200);assert.equal(verifyAdminPassword(b.password,x.calls[0].p.p_hash),true);assert.equal(x.calls[0].p.password,undefined);assert.equal(x.r.body.passwordHash,undefined);assert.equal(x.calls[0].p.p_expected,-1);
 const y=await invoke({action:'status',teacherId:teacher,enabled:true,expectedRevision:0},{reply:{success:false,code:'STALE_REVISION'}});assert.equal(y.r.statusCode,409);assert.equal(y.calls.length,1);
});
test('M-142B browser transport refreshes CSRF and never retries mutation',async()=>{
 const calls=[],api=createCounselorAdminApi(async function(path,o){assert.equal(this,globalThis);calls.push({path,o});return {ok:path.endsWith('bootstrap'),status:path.endsWith('bootstrap')?200:409,json:async()=>path.endsWith('bootstrap')?{success:true,csrfToken:'a'.repeat(43)}:{success:false}};});
 await assert.rejects(()=>api.call({action:'status',teacherId:teacher,enabled:true,expectedRevision:0}),e=>e.status===409);assert.equal(calls.length,2);assert.equal(JSON.parse(calls[1].o.body).expectedRevision,0);assert.equal(calls[1].o.credentials,'same-origin');
 const ui=readFileSync(new URL('../src/features/admin/counselors/CounselorAdminPreviewPage.jsx',import.meta.url),'utf8');assert.match(ui,/VITE_JG_COUNSELOR_ADMIN_UI_MODE==='preview'/);assert.match(ui,/setUncertain\(true\)/);assert.doesNotMatch(ui,/localStorage|sessionStorage/);
});
