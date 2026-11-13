import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {executeCounselorLifecycleM141} from '../server/api/_lib/counselorLifecycleM141.js';
import {createAdminPasswordHash} from '../server/api/_lib/adminPassword.js';
import {COUNSELOR_WRITE_COOKIE,counselorWriteCsrf} from '../server/api/_lib/counselorWriterM140.js';
import {createCounselorPreviewApi} from '../src/features/counselor/counselorPreviewApi.js';
const origin='https://m141.example',token=Buffer.alloc(32,141).toString('base64url');
const env={JG_COUNSELOR_SESSION_MODE:'preview',JG_COUNSELOR_WRITE_MODE:'preview',VERCEL_ENV:'preview',SUPABASE_URL:'https://jbalmcdlclnipljkurpe.supabase.co',SUPABASE_SECRET_KEY:'sb_secret_'+'X'.repeat(40),JG_COUNSELOR_WRITE_ORIGIN:origin,JG_COUNSELOR_WRITE_CSRF_SECRET:'synthetic-only-secret-'.repeat(3)};
export function response(){const headers={};return {headers,statusCode:200,setHeader(k,v){headers[k.toLowerCase()]=v;},getHeader(k){return headers[k.toLowerCase()];},status(v){this.statusCode=v;return this;},json(v){this.body=v;return this;}};}
function request(action,body){const req={url:'/api/counselor/'+action,method:action==='bootstrap'?'GET':'POST',query:{},headers:{host:'m141.example',origin,'sec-fetch-site':'same-origin','sec-fetch-mode':'cors','x-jg-counselor-mode':'preview',cookie:COUNSELOR_WRITE_COOKIE+'='+token},...(body===undefined?{}:{body})};if(body!==undefined)req.headers['content-type']='application/json';req.headers['x-jg-counselor-csrf']=counselorWriteCsrf(req,env.JG_COUNSELOR_WRITE_CSRF_SECRET);return req;}
const json=b=>({ok:true,status:200,json:async()=>b});
async function invoke(action,body,{config=env,change,reply=null,limiter=async()=>true}={}){const req=request(action,body),res=response(),calls=[];change?.(req);await executeCounselorLifecycleM141(req,res,{env:config,limiter,rest:async(path,o)=>{const p=JSON.parse(o.body);calls.push({path,p});return json(typeof reply==='function'?reply(path,p):reply);}});return {res,calls};}
test('M-141 default off, invalid flags and production deny before transport',async()=>{
 for(const config of [{},{...env,JG_COUNSELOR_SESSION_MODE:'on'},{...env,JG_COUNSELOR_WRITE_MODE:''},{...env,VERCEL_ENV:'production'}]){
 const {res,calls}=await invoke('bootstrap',undefined,{config});assert.equal(res.statusCode,503);assert.equal(calls.length,0);}
});
test('M-141 exact route, origin, duplicate cookies, CSRF and payload fail closed',async()=>{
 for(const [change,status] of [[r=>{r.url+='?x=1';},403],[r=>{r.headers.origin='https://evil.example';},403],[r=>{r.headers['sec-fetch-site']='cross-site';},403],[r=>{r.headers.cookie='jg_counselor_session=old';},401],[r=>{r.headers.cookie+='; '+r.headers.cookie;},401],[r=>{r.headers['x-jg-counselor-csrf']='a'.repeat(43);},403],[r=>{r.body.teacherId='forged';},422]]){
 const {res,calls}=await invoke('scoped-read',{month:'2027-01',studentId:null,cursor:null},{change});assert.equal(res.statusCode,status);assert.equal(calls.length,0);}
});
test('M-141 individual login issues fresh opaque secure cookie, never exports identity/hash/token',async()=>{
 const hash=createAdminPasswordHash('synthetic-password-141'),reply=(_path,p)=>p.p_action==='lookup'?{passwordHash:hash}:p.p_action==='issue'?{issued:true,expiresAt:'2027-01-01T00:00:00Z'}:{revoked:true};
 const result=await invoke('login',{login:'counselor.a',password:'synthetic-password-141'},{reply});
 assert.equal(result.res.statusCode,200);assert.deepEqual(result.res.body,{success:true,authenticated:true});
 assert.match(result.res.headers['set-cookie'],/^__Host-jg_counselor_write_session=[A-Za-z0-9_-]{43}; Path=\/; Secure; HttpOnly; SameSite=Strict; Max-Age=14400$/);
 assert.equal(result.calls[1].p.p_hash,hash);assert.match(result.calls[1].p.p_digest,/^[a-f0-9]{64}$/);assert.equal(result.calls[2].p.p_action,'revoke');
 const wrong=await invoke('login',{login:'counselor.a',password:'incorrect-password'},{reply});assert.equal(wrong.res.statusCode,401);assert.equal(wrong.calls.length,1);
 const unknown=await invoke('login',{login:'unknown',password:'incorrect-password'});assert.equal(unknown.res.statusCode,401);assert.deepEqual(unknown.res.body,wrong.res.body);
 const race=await invoke('login',{login:'counselor.a',password:'synthetic-password-141'},{reply:(_p,p)=>p.p_action==='lookup'?{passwordHash:hash}:null});assert.equal(race.res.statusCode,401);assert.equal(race.res.headers['set-cookie'],undefined);
});
test('M-141 bootstrap only returns CSRF after source session validation, all limiter failures deny',async()=>{
 const ok=await invoke('bootstrap',undefined,{reply:{authenticated:true}});assert.equal(ok.res.statusCode,200);assert.match(ok.res.body.csrfToken,/^[A-Za-z0-9_-]{43}$/);
 for(const reply of [null,{authenticated:true,teacherId:'leak'}]){const r=await invoke('bootstrap',undefined,{reply});assert.ok([401,503].includes(r.res.statusCode));assert.equal(r.res.body.csrfToken,undefined);}
 for(const limiter of [async()=>false,async()=>undefined,async()=>{throw Error('offline');},async(_q,r)=>{r.setHeader('X-RateLimit-Degraded','1');return true;}]){
 const r=await invoke('bootstrap',undefined,{limiter});assert.equal(r.res.statusCode,503);assert.equal(r.calls.length,0);}
});
test('M-141 scoped read validates DTO and sends no teacher identity, logout requires real revocation',async()=>{
 const body={month:'2027-01',studentId:null,cursor:null},row={studentId:'20000000-0000-4000-8000-000000000071',name:'Synthetic student',month:'2027-01',report:null};
 const r=await invoke('scoped-read',body,{reply:{rows:[row],nextCursor:null}});assert.equal(r.res.statusCode,200);assert.equal(r.calls[0].p.p_month,'2027-01-01');assert.equal(r.calls[0].p.p_action,'list');assert.equal(r.calls[0].p.teacherId,undefined);
 const bad=await invoke('scoped-read',body,{reply:{rows:[{...row,month:'2027-02'}],nextCursor:null}});assert.equal(bad.res.statusCode,503);
 const revoked=await invoke('logout',{}, {reply:{revoked:true}});assert.equal(revoked.res.statusCode,200);assert.match(revoked.res.headers['set-cookie'],/Max-Age=0/);
 const failed=await invoke('logout',{});assert.equal(failed.res.statusCode,503);assert.equal(failed.res.body.authenticated,undefined);
});
test('M-141 client bootstraps each operation, binds fetch, preserves CAS and never retries conflict',async()=>{
 const calls=[],row={studentId:'a',month:'2027-01',report:{id:'report',version:3}};
 const api=createCounselorPreviewApi(async function(path,o){assert.equal(this,globalThis);calls.push({path,o});return {ok:path.endsWith('bootstrap'),status:path.endsWith('bootstrap')?200:409,json:async()=>path.endsWith('bootstrap')?{success:true,csrfToken:'a'.repeat(43)}:{success:false}};});
 await assert.rejects(()=>api.save(row,'A','B'),e=>e.status===409);assert.equal(calls.length,2);assert.equal(JSON.parse(calls[1].o.body).expectedVersion,3);assert.equal(calls[1].o.credentials,'same-origin');
});
test('M-141 SQL and UI isolate privileges, lock selected grants and preserve disabled release gates',()=>{
 const read=p=>readFileSync(new URL(p,import.meta.url),'utf8');
 const sql=read('./fixtures/m141-counselor-session-lifecycle.sql');assert.match(sql,/nologin nosuperuser nocreatedb nocreaterole nobypassrls noinherit/);assert.match(sql,/array_agg\(locked.student_id/);assert.match(sql,/unnest\(locked_students\)/);assert.match(sql,/account_revoke after update or delete/);assert.match(sql,/p_hash is distinct from a.password_hash/);assert.match(sql,/m140_counselor_epoch=s.auth_epoch/);assert.doesNotMatch(sql,/pg_sleep|lock table|academic_admin|p_hold_ms/);
 const ui=read('../src/features/counselor/CounselorPreviewPage.jsx');assert.match(ui,/VITE_JG_COUNSELOR_UI_MODE==='preview'/);assert.match(ui,/setUncertain\(true\)/);assert.doesNotMatch(ui,/localStorage|sessionStorage/);
 assert.equal(JSON.parse(read('./fixtures/m095-source-writer-cutover-gates.json')).activateWriters,false);
});
