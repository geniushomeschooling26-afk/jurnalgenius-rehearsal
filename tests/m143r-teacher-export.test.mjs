import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';
import {executeTeacherJournalM143,teacherJournalDigest} from '../server/api/_lib/teacherJournalM143.js';
import {buildTeacherJournalCsv,TEACHER_JOURNAL_CSV_HEADER,teacherJournalCsvFilename} from '../server/api/_lib/teacherJournalCsvM143.js';
import {createCleanClient} from '../src/features/clean/cleanApi.js';
import {env,req,response,syntheticCookie,subject,teacher} from './m143g-teacher-harness.mjs';
const id='60000000-0000-4000-8000-000000001437',body={action:'export',format:'csv',journalId:id,expectedRevision:2};
const student={id:'M143-S',kategori:'SMA',nama:'Student, "A"',kelas:'X',status:'Hadir',nilai:90,keterangan:'',catatanAkademis:'Line 1\r\nLine 2',catatanSikap:'Cooperative'};
const journal={id,subjectId:subject,date:'2027-07-03',sessionKey:'m143-synthetic',material:'IPS',revision:2,students:[student]},dto={success:true,journal};
const filename=teacherJournalCsvFilename(id,2);
async function run(q,reply,e=env){const r=response(),calls=[];await executeTeacherJournalM143(q,r,{env:e,limiter:async(_q,_r,o)=>{assert.equal(o.failClosed,true);assert.equal(o.scope,'m143-teacher-export');assert.equal(o.limit,20);return true;},rest:async(path,o)=>{calls.push({path,p:JSON.parse(o.body)});return {status:200,ok:true,json:async()=>reply};}});return {r,calls};}
test('E3C3 exact scoped detail RPC and revision-fenced CSV attachment',async()=>{
 const {r,calls}=await run(req(body),dto);assert.equal(r.statusCode,200);assert.deepEqual(calls,[{path:'rpc/m143_teacher_read',p:{p_digest:teacherJournalDigest(req(body)),p_action:'detail',p_month:null,p_subject:null,p_journal:id,p_cursor:null}}]);
 assert.equal(r.getHeader('Cache-Control'),'no-store, private');assert.equal(r.getHeader('Content-Type'),'text/csv; charset=utf-8');assert.equal(r.getHeader('Content-Disposition'),'attachment; filename="'+filename+'"');assert.equal(r.body,buildTeacherJournalCsv(journal));
 assert.equal((await run(req(body),null)).r.statusCode,403);assert.equal((await run(req(body),{success:true,journal:{...journal,revision:3}})).r.statusCode,409);
 for(const bad of [{success:true,journal:{...journal,id:'60000000-0000-4000-8000-000000001438'}},{success:true,journal:{...journal,students:[{...student,guardianPhone:'secret'}]}},{...dto,raw:'secret'},{success:true,journal:{...journal,students:[]}}]){
  const x=await run(req(body),bad);assert.equal(x.r.statusCode,503);assert.equal(x.r.getHeader('Content-Disposition'),undefined);
 }
});
test('E3C3 rejects forged caller fields, format, stale credentials, CSRF and disabled preview without IO',async()=>{
 const noCsrf=req(body);delete noCsrf.headers['x-jg-teacher-csrf'];
 for(const [q,e] of [[req({...body,teacherId:teacher}),env],[req({...body,payload:journal}),env],[req({...body,format:'html'}),env],[req({...body,expectedRevision:-1}),env],[req({...body,expectedRevision:2.5}),env],[req(body,null),env],[noCsrf,env],[req(body,syntheticCookie),{}]]){
  const {r,calls}=await run(q,dto,e);assert.ok(r.statusCode>=400);assert.equal(calls.length,0);assert.equal(r.getHeader('Content-Disposition'),undefined);
 }
});
test('E3C3 CSV exact columns, unicode, multiline, quote escaping and formula neutralization',()=>{
 const csv=buildTeacherJournalCsv(journal);
 assert.ok(csv.startsWith('\uFEFF'+TEACHER_JOURNAL_CSV_HEADER+'\r\n'));
 assert.ok(csv.includes('"Student, ""A"""'));assert.ok(csv.includes('"Line 1\r\nLine 2"'));assert.ok(csv.includes('"90"'));assert.ok(csv.endsWith('\r\n'));assert.ok(!csv.includes(journal.sessionKey));
 for(const value of ['=1+1','+SUM(1,2)','-1+2','@SUM(1)','  =1','\t=1','\rhello','\nhello','\u200b=1','＝1','＋1','－1','＠1']){
  const x=buildTeacherJournalCsv({...journal,material:value,students:[{...student,catatanSikap:value}]});assert.ok(x.includes('"'+ "'"+value.replaceAll('"','""')+'"'),JSON.stringify(value));
 }
 assert.ok(buildTeacherJournalCsv({...journal,students:[{...student,nilai:null,nama:'Siti Nur Á'}]}).includes('"Siti Nur Á"'));
 assert.ok(buildTeacherJournalCsv({...journal,students:[{...student,nilai:null}]}).includes('"Hadir","",""'));
});
test('E3C3 browser validates exact CSV attachment and uses fresh CSRF without legacy fallback',async()=>{
 const calls=[];const good=buildTeacherJournalCsv(journal),type='text/csv; charset=utf-8',disposition='attachment; filename="'+filename+'"';let mode='good';
 const api=createCleanClient('teacher',{env:{VITE_JG_TEACHER_JOURNAL_UI_MODE:'preview'},fetchImpl:async(path,o)=>{calls.push({path,o});if(path.endsWith('/bootstrap'))return new Response(JSON.stringify({success:true,teacher:{id:teacher,name:'Teacher'},csrfToken:'A'.repeat(43)}));return new Response(mode==='body'?'html':good,{headers:{'Content-Type':mode==='mime'?'text/html':type,'Content-Disposition':mode==='filename'?'attachment; filename="wrong.csv"':disposition}});}});
 const result=await api.download(body);assert.equal(result.filename,filename);assert.equal(await result.blob.text(),good.slice(1));assert.equal(calls.length,2);assert.equal(calls[1].path,'/api/teacher/journal');assert.equal(calls[1].o.headers['X-JG-Teacher-CSRF'],'A'.repeat(43));assert.deepEqual(JSON.parse(calls[1].o.body),body);assert.equal(calls[1].o.cache,'no-store');
 for(const bad of ['body','mime','filename']){mode=bad;await assert.rejects(api.download(body));}
 const before=calls.length;await assert.rejects(api.download({...body,format:'html'}));assert.equal(calls.length,before);
 const ui=readFileSync(new URL('../src/features/clean/TeacherJournalPreview.jsx',import.meta.url),'utf8');assert.match(ui,/expectedRevision:j\.revision/);assert.match(ui,/Simpan dengan aman; berisi data siswa/);
});
