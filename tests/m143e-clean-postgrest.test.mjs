import test from 'node:test';import assert from 'node:assert/strict';import crypto from 'node:crypto';
import {executeCleanReports} from '../server/api/_lib/cleanReportsM143.js';
import {enforceRateLimit} from '../server/api/_lib/rateLimit.js';
import {student,other,legacyId,env,request,response,profileData,digest,snapshot} from './m143e-clean-http-harness.mjs';
import {buildDraftPdf} from '../server/api/_lib/reportDraftPdf.js';import {buildDraftXlsx} from '../server/api/_lib/reportDraftXlsx.js';
const base=process.env.JG_M143_TEST_BASE,secret=process.env.JG_M143_JWT_SECRET;
assert.equal(base,'http://m143-rest:3001');assert.ok(secret?.length>=32);
function jwt(role){const a=Buffer.from(JSON.stringify({alg:'HS256',typ:'JWT'})).toString('base64url'),b=Buffer.from(JSON.stringify({role,exp:Math.floor(Date.now()/1000)+600})).toString('base64url');return a+'.'+b+'.'+crypto.createHmac('sha256',secret).update(a+'.'+b).digest('base64url');}
const rest=(path,opts={},role='service_role')=>fetch(base+'/'+path,{method:opts.method||'GET',body:opts.body,headers:{'Content-Type':'application/json',Authorization:'Bearer '+jwt(role)},signal:AbortSignal.timeout(15000)});
const rpc=(name,p,role)=>rest('rpc/'+name,{method:'POST',body:JSON.stringify(p)},role);
const limiter=(req,res,opts)=>enforceRateLimit(req,res,opts,{consumeRateLimitImpl:async(_q,scope,limit,windowSeconds)=>{const r=await rpc('consume_api_rate_limit',{p_key:'m143e:'+scope,p_limit:limit,p_window_seconds:windowSeconds});assert.equal(r.status,200);return r.json();}});
async function call(body,bootstrap=false){const res=response();await executeCleanReports(request(body,bootstrap),res,{env,rest,limiter});return res;}
const b=(action,extra={})=>({action,studentId:student,month:'2026-01',...extra});
test('M-143D1 actual clean PostgREST transport: staff, academic CAS, preview, archive integrity, both exports, scope and revoke',async()=>{
 const boot=await call(null,true);assert.equal(boot.statusCode,200,JSON.stringify(boot.body));assert.match(boot.body.csrfToken,/^[A-Za-z0-9_-]{43}$/);
 const read=await call({action:'profile_read',studentId:student});assert.equal(read.statusCode,200,JSON.stringify(read.body));assert.equal(read.body.profile.version,1);
 const saved=await call({action:'profile_save',studentId:student,data:profileData});assert.equal(saved.statusCode,200,JSON.stringify(saved.body));assert.equal(saved.body.profile.version,2);assert.equal(saved.body.profile.guardianName,profileData.guardianName);
 const stale=await call({action:'profile_save',studentId:student,data:profileData});assert.equal(stale.statusCode,409);
 const denied=await call({action:'profile_read',studentId:other});assert.equal(denied.statusCode,403);
 const attitude=await call({action:'attitudes_read',studentId:student,month:'2027-03'});assert.equal(attitude.statusCode,200,JSON.stringify(attitude.body));assert.equal(attitude.body.attitude.kerajinan,'A');
 const preview=await call(b('preview'));assert.equal(preview.statusCode,200,JSON.stringify(preview.body));assert.equal(preview.body.preview.counselor.status,'submitted');assert.equal(preview.body.preview.profile.version,2);
 const created=await call(b('create'));assert.equal(created.statusCode,201,JSON.stringify(created.body));const id=created.body.archive.id;
 const reused=await call(b('create'));assert.equal(reused.statusCode,200,JSON.stringify(reused.body));assert.equal(reused.body.archive.id,id);assert.equal(reused.body.archive.reused,true);
 const detail=await call(b('detail',{archiveId:id}));assert.equal(detail.statusCode,200,JSON.stringify(detail.body));assert.deepEqual(detail.body.archive.snapshot,preview.body.preview);assert.equal(Object.hasOwn(detail.body,'digestInput'),false);
 const old=await call(b('detail',{archiveId:legacyId}));assert.equal(old.statusCode,200,JSON.stringify(old.body));assert.deepEqual(old.body.archive.snapshot,snapshot);
 for(const [archiveId,source] of [[id,detail.body.archive.snapshot],[legacyId,snapshot]])for(const format of ['pdf','xlsx']){
  const x=await call(b('export',{archiveId,format}));assert.equal(x.statusCode,200,JSON.stringify(Buffer.isBuffer(x.body)?'bytes':x.body));assert.deepEqual(x.body,format==='pdf'?buildDraftPdf(source):buildDraftXlsx(source));
 }
 const recap=await call({action:'recap',studentId:student,month:'2027-03',cursor:null});assert.equal(recap.statusCode,200,JSON.stringify(recap.body));assert.equal(recap.body.studentId,student);assert.equal(recap.body.rows.length,0);
 assert.equal((await call({action:'recap',studentId:other,month:'2027-03',cursor:null})).statusCode,403);
 for(const table of ['students','teachers','subjects','journals','journal_students','journal_audit_logs','counselor_reports','counselor_report_events','m140_counselor_write_audits','m142_counselor_admin_audits','m107_master_write_audits','m124_student_create_audits','m126_student_mutation_audits','m101_academic_write_audits','m104_journal_write_audits'])for(const role of ['anon','authenticated','service_role'])assert.ok((await rest(table+'?select=*',{method:'GET'},role)).status>=400,table+' '+role);
 const corrupt=await call(b('detail',{archiveId:'60000000-0000-4000-8000-000000000143'}));assert.equal(corrupt.statusCode,409);
 const list=await call(b('list',{cursor:null}));assert.equal(list.statusCode,200,JSON.stringify(list.body));assert.ok(list.body.archives.some(x=>x.id===id));assert.ok(list.body.archives.some(x=>x.id===legacyId));
 const wrong=await call(b('detail',{archiveId:id,month:'2026-02'}));assert.equal(wrong.statusCode,403);
 for(const path of ['student_report_draft_archives?select=id','student_academic_profiles?select=student_id','student_monthly_attitudes?select=id']){const r=await rest(path);assert.ok(r.status>=400,path);}
 const args={p_digest:digest,p_action:'detail',p_student:student,p_month:'2026-01-01',p_archive:id,p_format:null,p_cursor_at:null,p_cursor_id:null,p_request:null};
 for(const role of ['anon','authenticated'])assert.ok((await rpc('m143_archive_access',args,role)).status>=400);
 assert.equal((await (await rpc('m138_revoke_staff_session',{p_session_digest:digest})).json()),true);
 assert.equal((await call(b('detail',{archiveId:id}))).statusCode,403);
});
