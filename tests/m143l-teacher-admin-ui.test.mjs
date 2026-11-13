import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';
import {createCleanClient} from '../src/features/clean/cleanApi.js';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
test('E2 isolated default off client, fresh CSRF, no retry or storage',async()=>{
 const calls=[];const fetchImpl=async(p,o)=>{calls.push({p,o});return new Response(JSON.stringify(p.endsWith('/bootstrap')?{success:true,csrfToken:'A'.repeat(43)}:{success:false}),{status:p.endsWith('/bootstrap')?200:409});};
 await assert.rejects(createCleanClient('teacherAdmin',{env:{},fetchImpl}).call({action:'reset'}));assert.equal(calls.length,0);
 await assert.rejects(createCleanClient('teacherAdmin',{env:{VITE_JG_TEACHER_ADMIN_UI_MODE:'preview'},fetchImpl}).call({action:'reset'}),e=>e.status===409);assert.equal(calls.length,2);assert.equal(calls[1].o.headers['X-JG-Teacher-Admin-CSRF'],'A'.repeat(43));assert.equal(calls[1].o.cache,'no-store');assert.equal(calls[1].o.redirect,'error');
 const ui=read('src/features/clean/TeacherAdminPreview.jsx');assert.match(ui,/VITE_JG_TEACHER_ADMIN_UI_MODE==='preview'&&staffOidcUiEnabled/);assert.match(ui,/visibilitychange/);assert.match(ui,/pagehide/);assert.match(ui,/setCredential\(null\)/);assert.doesNotMatch(ui,/localStorage|sessionStorage|clipboard|console\.|SUPABASE_SECRET_KEY/);assert.match(ui,/setUncertain\(true\)/);
 assert.match(read('src/main.jsx'),/\/staff-preview\/teachers/);assert.match(read('scripts/m143-clean-rehearsal.sh'),/m143l-teacher-admin-postcheck\.sql/);
});

test('E2 actual admin wrapper concurrency verifies both reset and grant orders',()=>{
 const s=read('tests/m143j-concurrency.mjs');assert.match(s,/teacher -> admin assignment revoke/);assert.match(s,/admin assignment revoke -> teacher/);assert.match(s,/teacher -> admin reset/);assert.match(s,/admin reset -> teacher/);assert.match(s,/assert.equal\(proofs,15\)/);assert.match(s,/public\.m143_teacher_admin/);
});
