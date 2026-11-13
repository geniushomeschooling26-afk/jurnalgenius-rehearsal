import test from 'node:test';import assert from 'node:assert/strict';
import {executeTeacherAdminM143} from '../server/api/_lib/teacherAdminM143.js';
import {resolveApiRoute} from '../server/api/router.js';
import {verifyAdminPassword} from '../server/api/_lib/adminPassword.js';
import {makeStaffSessionCsrfToken} from '../server/api/_lib/staffIndividualSession.js';
import {env as base,origin,token,response,student,other,digest} from './m143e-clean-http-harness.mjs';
import {teacher,subject} from './m143g-teacher-harness.mjs';
const secret='m143-teacher-admin-'.repeat(4),env={...base,JG_TEACHER_ADMIN_MODE:'preview',JG_TEACHER_ADMIN_ORIGIN:origin,JG_TEACHER_ADMIN_CSRF_SECRET:secret};
const path='/api/admin/teacher-administration',provision={action:'provision',teacherId:teacher,expectedRevision:-1,login:'m143-operator-teacher'},reply={success:true,teacherId:teacher,revision:0,enabled:false};
function req(b,boot=false){const r={url:path+(boot?'/bootstrap':''),method:boot?'GET':'POST',query:{},headers:{host:'staff.example.test','sec-fetch-site':'same-origin','x-jg-teacher-admin-mode':'preview',cookie:'__Host-jg_staff_session='+token}};if(!boot){r.body=b;r.headers.origin=origin;r.headers['content-type']='application/json';r.headers['x-jg-teacher-admin-csrf']=makeStaffSessionCsrfToken(r,{secret:'m143:teacher-admin:'+secret});}return r;}
async function run(b,d,opts={}){const r=response(),calls=[];await executeTeacherAdminM143(opts.req||req(b),r,{env:opts.env||env,limiter:async(_q,_r,o)=>{assert.equal(o.failClosed,true);return opts.allowed??true;},rest:async(p,o)=>{calls.push({p,args:JSON.parse(o.body),raw:o.body});return {status:opts.status??200,ok:!opts.status,json:async()=>d};}});return {r,calls};}
test('E2 exact routes, default-off, provenance, CSRF, body and rate gates before RPC',async()=>{
 assert.ok(resolveApiRoute('admin/teacher-administration'));assert.ok(resolveApiRoute('admin/teacher-administration/bootstrap'));assert.equal(resolveApiRoute('admin/teacher-administration/extra'),null);
 for(const e of [{},{...env,JG_STAFF_DB_CONTRACT:'fixture'},{...env,VERCEL_ENV:'production'}]){const x=await run(provision,reply,{env:e});assert.equal(x.r.statusCode,503);assert.equal(x.calls.length,0);}
 for(const mutate of [q=>q.headers.origin='https://evil.test',q=>delete q.headers['x-jg-teacher-admin-csrf'],q=>q.headers.cookie='__Host-jg_staff_session=bad',q=>q.query.extra='1',q=>q.url+='/extra',q=>q.body.password='caller supplied',q=>q.body.actorId=other,q=>q.body.expectedRevision=0]){const r=req({...provision});mutate(r);const x=await run(provision,reply,{req:r});assert.ok(x.r.statusCode>=400);assert.equal(x.calls.length,0);}
 const x=await run(provision,reply,{allowed:false});assert.equal(x.r.statusCode,503);assert.equal(x.calls.length,0);
});
test('E2 server-generated credential appears only after strict success; no plaintext in RPC, no automatic retry',async()=>{
 const x=await run(provision,reply);assert.equal(x.r.statusCode,200);assert.match(x.r.body.generatedPassword,/^[A-Za-z0-9_-]{32}$/);assert.equal(x.r.getHeader('Cache-Control'),'no-store, private');
 const p=x.calls[0].args;assert.equal(p.p_digest,digest);assert.equal(p.p_login,provision.login);assert.equal(p.p_expected,-1);assert.ok(verifyAdminPassword(x.r.body.generatedPassword,p.p_hash));assert.ok(!x.calls[0].raw.includes(x.r.body.generatedPassword));assert.equal(x.calls[0].p,'rpc/m143_teacher_admin');
 const y=await run(provision,reply);assert.notEqual(x.r.body.generatedPassword,y.r.body.generatedPassword);
 const reset=await run({action:'reset',teacherId:teacher,expectedRevision:1},{...reply,revision:2});assert.match(reset.r.body.generatedPassword,/^[A-Za-z0-9_-]{32}$/);assert.equal(reset.calls[0].args.p_login,null);
 for(const d of [{...reply,enabled:true},{...reply,passwordHash:'leak'},{...reply,teacherId:other},{success:false,code:'STALE_REVISION'}]){const z=await run(provision,d);assert.ok(z.r.statusCode>=400);assert.ok(!Object.hasOwn(z.r.body,'generatedPassword'));assert.equal(z.calls.length,1);}
 const outage=await run(provision,reply,{status:503});assert.equal(outage.r.statusCode,503);assert.equal(outage.calls.length,1);assert.ok(!Object.hasOwn(outage.r.body,'generatedPassword'));
});
test('E2 navigation and exact assignment projection, no password on read/status',async()=>{
 const row={id:teacher,name:'Synthetic Teacher',active:true};
 const boot=await run(null,{success:true,role:'academic_admin'},{req:req(null,true)});assert.equal(boot.r.statusCode,200);assert.equal(boot.calls[0].p,'rpc/m143_teacher_admin_navigation');
 const list=await run({action:'teachers',cursor:null},{success:true,rows:[row],nextCursor:null});assert.equal(list.r.statusCode,200);
 const dup=await run({action:'teachers',cursor:null},{success:true,rows:[row,row],nextCursor:null});assert.equal(dup.r.statusCode,503);
 const b={action:'read_assignment',teacherId:teacher,studentId:student,subjectId:subject,month:'2027-12'},d={success:true,teacherId:teacher,studentId:student,subjectId:subject,month:b.month,revision:-1,enabled:null};
 const read=await run(b,d);assert.equal(read.r.statusCode,200);assert.equal(read.calls[0].args.p_month,'2027-12-01');assert.equal(read.calls[0].args.p_subject,subject);assert.equal(read.calls[0].args.p_hash,null);assert.ok(!Object.hasOwn(read.r.body,'generatedPassword'));
 const mismatch=await run(b,{...d,studentId:other});assert.equal(mismatch.r.statusCode,503);
 const status=await run({action:'status',teacherId:teacher,expectedRevision:0,enabled:true},{...reply,enabled:true,revision:1});assert.equal(status.r.statusCode,200);assert.ok(!Object.hasOwn(status.r.body,'generatedPassword'));
});
