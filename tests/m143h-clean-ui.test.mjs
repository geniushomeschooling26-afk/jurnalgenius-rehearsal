import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';import {createCleanClient} from '../src/features/clean/cleanApi.js';
const env={VITE_JG_TEACHER_JOURNAL_UI_MODE:'preview',VITE_JG_CLEAN_REPORT_UI_MODE:'preview'},csrf='A'.repeat(43),id='60000000-0000-4000-8000-000000001436';
const response=(body,status=200)=>new Response(JSON.stringify(body),{status,headers:{'Content-Type':'application/json'}});
test('D3 client default off, fresh bootstrap per action, no retry or legacy fallback',async()=>{
 const calls=[];const fetchImpl=async(path,o)=>{calls.push({path,o});return path.endsWith('/bootstrap')?response({success:true,csrfToken:csrf,teacher:{id,name:'T'}}):response({success:false},409);};
 await assert.rejects(createCleanClient('teacher',{env:{},fetchImpl}).call({action:'login'}));assert.equal(calls.length,0);
 const api=createCleanClient('teacher',{env,fetchImpl});await assert.rejects(api.call({action:'replace'}),e=>e.status===409);assert.equal(calls.length,2);assert.equal(calls[1].o.headers['X-JG-Teacher-CSRF'],csrf);assert.equal(calls[1].o.credentials,'same-origin');assert.equal(calls[1].o.redirect,'error');assert.equal(calls[1].path,'/api/teacher/journal');
});
test('D3 report download checks MIME, magic and uses POST exact archive scope',async()=>{
 const body={action:'export',studentId:id,month:'2026-01',archiveId:id,format:'pdf'},calls=[];
 let invalid=false;const api=createCleanClient('report',{env,fetchImpl:async(path,o)=>{calls.push({path,o});return path.endsWith('/bootstrap')?response({success:true,csrfToken:csrf}):new Response(invalid?'html':'%PDF-synthetic',{headers:{'Content-Type':'application/pdf'}});}});
 const file=await api.download(body);assert.equal(file.filename,'JurnalGenius-DRAF-2026-01-60000000.pdf');assert.deepEqual(JSON.parse(calls[1].o.body),body);assert.equal(calls[1].o.headers['X-JG-Report-CSRF'],csrf);invalid=true;await assert.rejects(api.download(body));assert.equal(calls.length,4);
});
test('D3 separate gated routes, no persistent student data, no direct database or legacy report API',()=>{
 const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');const main=read('src/main.jsx');assert.match(main,/\/teacher-preview\/journal/);assert.match(main,/\/staff-preview\/reports/);
 for(const path of ['src/features/clean/TeacherJournalPreview.jsx','src/features/clean/CleanReportPreview.jsx','src/features/clean/cleanApi.js'])assert.doesNotMatch(read(path),/localStorage|sessionStorage|SUPABASE_SECRET_KEY|\/api\/journals['"]|\/api\/admin\/report-draft-archives/);
 assert.match(read('src/features/clean/CleanReportPreview.jsx'),/listPreviewStaffStudents/);
});
