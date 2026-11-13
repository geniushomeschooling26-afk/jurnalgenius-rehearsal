import test from 'node:test';import assert from 'node:assert/strict';
import {executeTeacherJournalM143,teacherJournalDigest,blockLegacyTeacherJournal} from '../server/api/_lib/teacherJournalM143.js';
import {resolveApiRoute} from '../server/api/router.js';import {createAdminPasswordHash} from '../server/api/_lib/adminPassword.js';
import {env,req,response,syntheticCookie,teacher,subject,student,password,login,lesson} from './m143g-teacher-harness.mjs';
async function run(q,reply,e=env){const r=response(),calls=[];await executeTeacherJournalM143(q,r,{env:e,limiter:async(_q,_r,o)=>{assert.equal(o.failClosed,true);return true;},rest:async(path,o)=>{calls.push({path,p:JSON.parse(o.body)});return {status:200,ok:true,json:async()=>typeof reply==='function'?reply(path,calls.at(-1).p):reply};}});return {r,calls};}
test('M-143D2B exact route, default OFF, teacher-only cookie, provenance and CSRF',async()=>{
 assert.ok(resolveApiRoute('teacher/journal'));assert.ok(resolveApiRoute('teacher/journal/bootstrap'));
 assert.equal((await run(req(lesson),null,{})).calls.length,0);
 for(const mutate of [q=>q.headers.origin='https://evil.test',q=>delete q.headers['x-jg-teacher-csrf'],q=>q.headers.cookie='__Host-jg_staff_session='+Buffer.alloc(32).toString('base64url'),q=>q.headers.cookie=syntheticCookie+'; '+syntheticCookie,q=>q.query.id=teacher,q=>q.body.payload.kakakPengajar='Forged']){
  const q=req(structuredClone(lesson));mutate(q);const {r,calls}=await run(q,null);assert.ok(r.statusCode>=400);assert.equal(calls.length,0);
 }
 const r=response();assert.equal(blockLegacyTeacherJournal({},r,{}),false);assert.equal(blockLegacyTeacherJournal({},r,{JG_STAFF_DB_CONTRACT:'clean-m143'}),true);assert.equal(r.statusCode,503);
});
test('M-143D2B teacher login scrypt, rotation, purpose-separated secure cookie',async()=>{
 const hash=createAdminPasswordHash(password);const {r,calls}=await run(req({action:'login',login,password}),(path,p)=>p.p_action==='lookup'?{passwordHash:hash}:p.p_action==='issue'?{issued:true,expiresAt:'2027-01-01T00:00:00Z'}:{revoked:true});
 assert.equal(r.statusCode,200);assert.deepEqual(calls.map(c=>c.p.p_action),['lookup','issue','revoke']);assert.match(r.getHeader('Set-Cookie'),/^__Host-jg_teacher_journal=[A-Za-z0-9_-]{43}; Path=\/; Secure; HttpOnly; SameSite=Strict; Max-Age=14400$/);assert.notEqual(calls[1].p.p_digest,teacherJournalDigest(req(lesson)));assert.equal(calls[2].p.p_digest,teacherJournalDigest(req(lesson)));
 const wrong=await run(req({action:'login',login,password:'wrong'},null),{passwordHash:hash});assert.equal(wrong.r.statusCode,401);assert.equal(wrong.calls.length,1);
});
test('M-143D2B write never forwards caller teacher identity, strict response and no fallback',async()=>{
 const x={success:true,journalId:'60000000-0000-4000-8000-000000001437',teacherId:teacher,operation:'create',revision:0,affectedStudents:[student],oldMonth:null,newMonth:'2027-07-01',masterEpoch:4};
 const {r,calls}=await run(req(lesson),x);assert.equal(r.statusCode,201);assert.equal(calls[0].path,'rpc/m143_teacher_write');assert.equal(calls[0].p.p_subject,subject);assert.equal(Object.hasOwn(calls[0].p.p_payload,'kakakPengajar'),false);assert.equal(Object.hasOwn(calls[0].p.p_payload,'mataPelajaran'),false);
 assert.equal((await run(req(lesson),{success:false,code:'TEACHER_SCOPE_DENIED'})).r.statusCode,403);
 assert.equal((await run(req(lesson),{...x,revision:2})).r.statusCode,503);
});
test('M-143D2B bootstrap and roster project only exact DTO, denied scope',async()=>{
 const boot=await run(req(null,syntheticCookie,true),{success:true,teacher:{id:teacher,name:'Teacher'}});assert.equal(boot.r.statusCode,200);assert.match(boot.r.body.csrfToken,/^[A-Za-z0-9_-]{43}$/);
 const q=req({action:'roster',subjectId:subject,month:'2027-07',cursor:null});const row={id:student,code:'M143-S',category:'SMA',level:'SMA',name:'Student',active:true};
 assert.equal((await run(q,{success:true,rows:[row],nextCursor:null})).r.statusCode,200);
 assert.equal((await run(q,{success:true,rows:[{...row,guardianPhone:'not allowed'}],nextCursor:null})).r.statusCode,503);
 assert.equal((await run(q,null)).r.statusCode,403);
});
