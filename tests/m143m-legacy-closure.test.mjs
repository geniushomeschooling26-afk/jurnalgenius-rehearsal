import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';
import {cleanLegacyClosureRequested} from '../server/api/_lib/legacyClosureM143.js';
import {resolveApiRoute} from '../server/api/router.js';
import {executeCleanReports} from '../server/api/_lib/cleanReportsM143.js';
import {env,request,response,student,other,digest} from './m143e-clean-http-harness.mjs';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const routes=['admin/dashboard','admin/recap','admin/counselor-reports','admin/sync','admin/sync-retry','sync-status','health','admin/login','admin/academic-session','admin/session','journals','export-jurnal','master-data','sync-journal-sheet','retry-sheet-sync','admin/students','admin/teachers','admin/subjects','admin/teachers/10000000-0000-4000-8000-000000000143','admin/subjects/30000000-0000-4000-8000-000000001433','admin/teachers/10000000-0000-4000-8000-000000000143/status','admin/subjects/30000000-0000-4000-8000-000000001433/status'];
test('E3 clean family flags deny all residual legacy HTTP access before external IO',async()=>{
 assert.equal(cleanLegacyClosureRequested({}),false);
 const keys=['JG_STAFF_DB_CONTRACT','JG_TEACHER_JOURNAL_MODE','JG_STAFF_REPORT_MODE','JG_TEACHER_ADMIN_MODE','JG_LEGACY_CLOSURE_MODE'];
 const saved=Object.fromEntries(keys.map(k=>[k,process.env[k]]));const oldFetch=globalThis.fetch;let calls=0;
 try{
 globalThis.fetch=async()=>{calls++;throw Error('E3_UNEXPECTED_NETWORK');};
 for(const flag of keys){for(const k of keys)delete process.env[k];process.env[flag]='invalid-nonempty';
 for(const path of routes){const r=response(),route=resolveApiRoute(path);assert.ok(route,path);const method=/\/status$|\/[a-f0-9-]{36}$/.test(path)?'PATCH':path.endsWith('retry')||path.endsWith('login')||path==='sync-journal-sheet'||path==='retry-sheet-sync'?'POST':'GET';
 await route.handler({method,url:'/api/'+path,headers:{},query:route.params,body:{}},r);assert.equal(r.statusCode,503,path);assert.match(r.body.error.code,/LEGACY_(CLEAN|JOURNAL)_ROUTE_BLOCKED/,path);assert.equal(r.getHeader('Cache-Control'),'no-store, private');}
 }assert.equal(calls,0);
 }finally{globalThis.fetch=oldFetch;for(const k of keys){if(saved[k]===undefined)delete process.env[k];else process.env[k]=saved[k];}}
});
const id='60000000-0000-4000-8000-000000001436',body={action:'recap',studentId:student,month:'2027-03',cursor:null};
const row={journalId:id,date:'2027-03-01',teacher:'Synthetic Teacher',subject:'IPS',material:'History',revision:0,attendance:'Hadir',attendanceNote:'',score:90,academicNote:'Note',attitudeNote:'Good'};
const dto={success:true,studentId:student,month:body.month,gateRevision:4,masterEpoch:2,rows:[row],hasMore:false,nextCursor:null};
async function run(b,d){const r=response(),calls=[];await executeCleanReports(request(b),r,{env,limiter:async()=>true,rest:async(p,o)=>{calls.push({p,args:JSON.parse(o.body)});return {status:200,ok:true,json:async()=>d};}});return {r,calls};}
test('E3 scoped recap API enforces exact student/month/cursor and never forwards other members',async()=>{
 const x=await run(body,dto);assert.equal(x.r.statusCode,200);assert.equal(x.calls[0].p,'rpc/m143_student_recap');assert.deepEqual(x.calls[0].args,{p_digest:digest,p_student:student,p_month:'2027-03-01',p_cursor:null,p_gate:null,p_epoch:null});
 for(const d of [{...dto,studentId:other},{...dto,month:'2027-04'},{...dto,rows:[{...row,students:[]}]},{...dto,rows:[row,row]},{...dto,hasMore:true,nextCursor:id}])assert.equal((await run(body,d)).r.statusCode,503);
 const cursor={journalId:id,gateRevision:4,masterEpoch:2},b={...body,cursor};
 const page=await run(b,{...dto,rows:[]});assert.equal(page.r.statusCode,200);assert.equal(page.calls[0].args.p_gate,4);assert.equal(page.calls[0].args.p_epoch,2);
 assert.equal((await run(b,{...dto,gateRevision:5,rows:[]})).r.statusCode,503);assert.equal((await run(b,{success:false,code:'RECAP_CHANGED'})).r.statusCode,409);
 const invalid=await run({...body,cursor:id},dto);assert.equal(invalid.r.statusCode,422);assert.equal(invalid.calls.length,0);
});
test('E3 raw ACL closure and private returned-row wrappers remain independent of deployment',()=>{
 const s=read('db/rehearsal/m143/007-legacy-read-closure.sql');assert.match(s,/revoke select on public\.students,public\.teachers,public\.subjects,public\.journals,public\.journal_students/);
 assert.match(s,/m108_master_private\.m113_master_write_with_row/);assert.match(s,/m124_student_private\.m125_student_create_with_row/);
 assert.match(s,/sc\.student_id=p_student and sc\.grant_kind='manage'/);assert.match(s,/js\.student_id=p_student/);assert.match(s,/g<>p_gate or e<>p_epoch/);assert.match(s,/order by j\.id limit 51/);
 assert.doesNotMatch(s,/pg_sleep|p_hold_ms|grant select on .* to service_role/);
 assert.match(read('scripts/m143-clean-rehearsal.sh'),/m143m-clean-catalog\.sql/);
});
