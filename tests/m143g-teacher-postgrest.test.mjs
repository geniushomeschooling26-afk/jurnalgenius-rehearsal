import test from 'node:test';import assert from 'node:assert/strict';import crypto from 'node:crypto';
import {executeTeacherJournalM143} from '../server/api/_lib/teacherJournalM143.js';import {buildTeacherJournalCsv,teacherJournalCsvFilename} from '../server/api/_lib/teacherJournalCsvM143.js';
import {enforceRateLimit} from '../server/api/_lib/rateLimit.js';
import {env,req,response,teacher,subject,student,lesson,login,password} from './m143g-teacher-harness.mjs';
const base=process.env.JG_M143_TEST_BASE,secret=process.env.JG_M143_JWT_SECRET;assert.equal(base,'http://m143-rest:3001');assert.ok(secret?.length>=32);
function jwt(role){const a=Buffer.from(JSON.stringify({alg:'HS256',typ:'JWT'})).toString('base64url'),b=Buffer.from(JSON.stringify({role,exp:Math.floor(Date.now()/1000)+600})).toString('base64url');return a+'.'+b+'.'+crypto.createHmac('sha256',secret).update(a+'.'+b).digest('base64url');}
const rest=(path,opts={},role='service_role')=>fetch(base+'/'+path,{method:opts.method||'GET',body:opts.body,headers:{'Content-Type':'application/json',Authorization:'Bearer '+jwt(role)},signal:AbortSignal.timeout(15000)});
const limiter=(q,r,o)=>enforceRateLimit(q,r,o,{consumeRateLimitImpl:async(_q,scope,limit,windowSeconds)=>{const x=await rest('rpc/consume_api_rate_limit',{method:'POST',body:JSON.stringify({p_key:'m143g:'+scope,p_limit:limit,p_window_seconds:windowSeconds})});assert.equal(x.status,200);return x.json();}});
async function call(body,cookie=null,boot=false){const r=response();await executeTeacherJournalM143(req(body,cookie,boot),r,{env,rest,limiter});return r;}
test('M-143D2B actual clean PostgREST teacher login, exact roster, create/replace, history, archive separation and revoke',async()=>{
 const logged=await call({action:'login',login,password});assert.equal(logged.statusCode,200,JSON.stringify(logged.body));const c=logged.getHeader('Set-Cookie').split(';')[0];
 const boot=await call(null,c,true);assert.equal(boot.statusCode,200,JSON.stringify(boot.body));assert.equal(boot.body.teacher.id,teacher);
 const list=await call({action:'subjects',month:'2027-07',cursor:null},c);assert.equal(list.statusCode,200,JSON.stringify(list.body));assert.deepEqual(list.body.rows.map(r=>r.id),[subject]);
 const roster=await call({action:'roster',month:'2027-07',subjectId:subject,cursor:null},c);assert.equal(roster.statusCode,200,JSON.stringify(roster.body));assert.deepEqual(roster.body.rows.map(r=>r.id),[student]);
 const create=await call(lesson,c);assert.equal(create.statusCode,201,JSON.stringify(create.body));const id=create.body.journalId;
 const firstStatus=await call({action:'deliveryStatus',journalId:id},c);assert.equal(firstStatus.statusCode,200);assert.deepEqual(firstStatus.body,{success:true,journalId:id,sourceRevision:0,latestAcknowledgedRevision:null,state:'pending'});
 const detail=await call({action:'detail',journalId:id},c);assert.equal(detail.statusCode,200,JSON.stringify(detail.body));assert.equal(detail.body.journal.students[0].nilai,90);
 const exportBody={action:'export',format:'csv',journalId:id,expectedRevision:0};
 const exported=await call(exportBody,c);assert.equal(exported.statusCode,200);assert.equal(exported.getHeader('Content-Type'),'text/csv; charset=utf-8');assert.equal(exported.getHeader('Content-Disposition'),'attachment; filename="'+teacherJournalCsvFilename(id,0)+'"');assert.equal(exported.body,buildTeacherJournalCsv(detail.body.journal));assert.match(exported.body,/Synthetic IPS lesson/);
 assert.equal((await call({...exportBody,journalId:'60000000-0000-4000-8000-000000001499'},c)).statusCode,403);
 const replace={...lesson,action:'replace',payload:{...lesson.payload,originalSessionKey:lesson.payload.sessionKey,sessionKey:'m143-http-teacher-next',materiPelajaran:'Updated synthetic lesson'}};
 const updated=await call(replace,c);assert.equal(updated.statusCode,200,JSON.stringify(updated.body));assert.equal(updated.body.revision,1);assert.equal((await call(replace,c)).statusCode,403); // original key no longer exists; no ownership oracle
 const stale={...replace,payload:{...replace.payload,originalSessionKey:replace.payload.sessionKey,sessionKey:'m143-http-stale'}};assert.equal((await call(stale,c)).statusCode,409);
 const currentStatus=await call({action:'deliveryStatus',journalId:id},c);assert.equal(currentStatus.statusCode,200);assert.deepEqual(currentStatus.body,{success:true,journalId:id,sourceRevision:1,latestAcknowledgedRevision:null,state:'pending'});
 assert.equal((await call({action:'deliveryStatus',journalId:'60000000-0000-4000-8000-000000001499'},c)).statusCode,403);
 for(const role of ['anon','authenticated'])assert.ok((await rest('rpc/m143_teacher_delivery_status',{method:'POST',body:JSON.stringify({p_digest:'a'.repeat(64),p_journal:id})},role)).status>=400);
 assert.equal((await call(exportBody,c)).statusCode,409);
 const revised=await call({...exportBody,expectedRevision:1},c);assert.equal(revised.statusCode,200);assert.match(revised.body,/Updated synthetic lesson/);assert.doesNotMatch(revised.body,/Synthetic IPS lesson/);
 const history=await call({action:'history',month:'2027-07',cursor:null},c);assert.equal(history.statusCode,200,JSON.stringify(history.body));assert.equal(history.body.rows[0].id,id);assert.equal(Object.hasOwn(history.body.rows[0],'students'),false);
 const denied=await call({...lesson,payload:{...lesson.payload,sessionKey:'m143-http-denied',tanggal:'2027-08-01'}},c);assert.equal(denied.statusCode,403);
 for(const role of ['anon','authenticated'])assert.ok((await rest('rpc/m143_teacher_read',{method:'POST',body:JSON.stringify({p_digest:'a'.repeat(64),p_action:'bootstrap',p_month:null,p_subject:null,p_journal:null,p_cursor:null})},role)).status>=400);
 const logout=await call({action:'logout'},c);assert.equal(logout.statusCode,200);assert.match(logout.getHeader('Set-Cookie'),/Max-Age=0$/);assert.equal((await call({action:'detail',journalId:id},c)).statusCode,403);assert.equal((await call({action:'deliveryStatus',journalId:id},c)).statusCode,403);assert.equal((await call({...exportBody,expectedRevision:1},c)).statusCode,403);
});
