import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';
import {staffDbContractReady,staffDbPayload} from '../server/api/_lib/staffDbContractM143.js';
import {executePreviewStaffStudentM127Mutation} from '../server/api/_lib/staffStudentMutationM127.js';
import {executePreviewStaffMasterMutation} from '../server/api/_lib/staffMasterPreviewCutover.js';
import {makeStaffSessionCsrfToken} from '../server/api/_lib/staffIndividualSession.js';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const sql=read('db/rehearsal/m143/002-guarded-master-student.sql');
test('M-143B clean master/student signatures, no synthetic grants, no holds, default closed',()=>{
 assert.doesNotMatch(sql,/p_hold_ms|pg_sleep|m\d{3}_test_|47000000-0000/);
 assert.doesNotMatch(sql,/insert into public\.m(?:107_master_global_grants|124_student_create_grants|049_staff_student_scopes)/i);
 assert.match(sql,/M143B_NONCANONICAL_BASELINE_REQUIRES_REVIEW/);assert.match(sql,/M143B_EXISTING_IDENTITY_COLLISION/);
 assert.match(sql,/m136_maintenance_private\.master_write_control values\(true,false\)/);
 assert.match(sql,/values\(true,false\)/);assert.match(sql,/enable always trigger m143_master_write_barrier/);
 for(const n of ['m125_student_create_with_row','m126_guarded_student_mutate','m128_scoped_student_read','m129_scoped_student_list','m113_master_write_with_row','m121_master_bootstrap_for_staff','m116_master_list_for_staff'])assert.ok(sql.includes('create function public.'+n));
});
test('M-143B clean transport removes hold only in explicit mode; invalid mode denied',()=>{
 const payload={p_session_digest:'x',p_hold_ms:0};assert.deepEqual(staffDbPayload({},payload),payload);
 assert.deepEqual(staffDbPayload({JG_STAFF_DB_CONTRACT:'clean-m143'},payload),{p_session_digest:'x'});
 assert.equal(staffDbContractReady({JG_STAFF_DB_CONTRACT:'typo'}),false);assert.throws(()=>staffDbPayload({JG_STAFF_DB_CONTRACT:'typo'},payload));assert.throws(()=>staffDbPayload({JG_STAFF_DB_CONTRACT:'clean-m143'},{p_hold_ms:1}));
});
const origin='https://staff.example.test',secret='M143-synthetic-only-'.repeat(3),id='20000000-0000-4000-8000-000000000143',actor='47000000-0000-4000-8000-000000000143';
const env={JG_STAFF_DB_CONTRACT:'clean-m143',VERCEL_ENV:'preview',JG_STAFF_OIDC_MODE:'preview',JG_STAFF_OIDC_APP_ORIGIN:origin,JG_STAFF_STUDENT_CUTOVER:'preview',JG_STAFF_STUDENT_MUTATION_MODE:'preview',JG_STAFF_STUDENT_ORIGIN:origin,JG_STAFF_STUDENT_CSRF_SECRET:secret,JG_STAFF_MASTER_CUTOVER:'preview',JG_STAFF_MASTER_ORIGIN:origin,JG_STAFF_MASTER_CSRF_SECRET:secret,SUPABASE_URL:'https://jbalmcdlclnipljkurpe.supabase.co',SUPABASE_SECRET_KEY:'sb_secret_'+'X'.repeat(40)};
function req(master=false){const r={method:master?'POST':'PATCH',url:master?'/api/admin/teachers':'/api/admin/students/'+id+'/status',query:master?{}:{id},headers:{host:'staff.example.test',origin,'sec-fetch-site':'same-origin','x-jg-student-mode':'preview','content-type':'application/json',cookie:'__Host-jg_staff_session='+Buffer.alloc(32,73).toString('base64url')},body:master?{name:'Guru Baru',code:'Guru Baru',expectedEpoch:0,requestId:'m143b-http'}:{isActive:false,expectedRevision:0}};r.headers['x-jg-staff-csrf']=makeStaffSessionCsrfToken(r,{secret});return r;}
function res(){const h={};return {statusCode:200,setHeader(k,v){h[k.toLowerCase()]=v;},getHeader(k){return h[k.toLowerCase()];},status(n){this.statusCode=n;return this;},json(b){this.body=b;return this;}};}
test('M-143B actual student handler clean payload, RPC failure never retries historical signature',async()=>{
 const calls=[],r=res();await executePreviewStaffStudentM127Mutation(req(),r,{env,limiter:async()=>true,rest:async(path,o)=>{calls.push({path,p:JSON.parse(o.body)});return {status:404,ok:false,json:async()=>({code:'PGRST202'})};}});
 assert.equal(r.statusCode,503);assert.equal(calls.length,1);assert.equal(calls[0].path,'rpc/m126_guarded_student_mutate');assert.equal(Object.hasOwn(calls[0].p,'p_hold_ms'),false);
 const denied=res();await executePreviewStaffStudentM127Mutation(req(),denied,{env:{...env,JG_STAFF_DB_CONTRACT:'typo'},limiter:async()=>{throw Error('unexpected limiter');},rest:async()=>{throw Error('unexpected network');}});assert.equal(denied.statusCode,503);
});
test('M-143B actual master handler uses M138 resolver and no hold, strict rate limiter',async()=>{
 const calls=[],r=res();await executePreviewStaffMasterMutation(req(true),r,{env,limiter:async(_q,_r,o)=>{assert.equal(o.failClosed,true);return true;},rest:async(path,o)=>{calls.push({path,p:JSON.parse(o.body)});if(path==='rpc/m138_resolve_staff_session')return {status:200,ok:true,json:async()=>({staffId:actor,role:'academic_admin'})};return {status:404,ok:false,json:async()=>({code:'PGRST202'})};}});
 assert.equal(r.statusCode,503);assert.deepEqual(calls.map(x=>x.path),['rpc/m138_resolve_staff_session','rpc/m113_master_write_with_row']);assert.ok(calls[0].p.p_session_digest);assert.equal(Object.hasOwn(calls[1].p,'p_hold_ms'),false);
});
