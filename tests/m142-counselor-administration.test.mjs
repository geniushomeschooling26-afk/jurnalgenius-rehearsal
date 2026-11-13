import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';
const read=p=>readFileSync(new URL(p,import.meta.url),'utf8');
test('M-142 restricted owner, default closed, exact actor and target scopes, no password hash read',()=>{
 const s=read('./fixtures/m142-counselor-administration.sql');
 assert.match(s,/nologin nosuperuser nocreatedb nocreaterole nobypassrls noinherit/);
 assert.match(s,/admin_control values\(true,false\)/);
 assert.match(s,/t\.session_digest=p_digest/);assert.match(s,/t\.auth_epoch=s\.m047_auth_epoch/);
 assert.match(s,/staff_id=actor and teacher_id=p_teacher and enabled for share/);
 assert.match(s,/staff_id=actor and student_id=p_student and grant_kind='manage' for share/);
 assert.match(s,/has_column_privilege\('m142_counselor_admin_owner','m140_counselor_private.accounts','password_hash','SELECT'\)/);
 assert.doesNotMatch(s,/pg_sleep|p_hold_ms|lock table/);
});
test('M-142 CAS and atomic audit, disposable runner and release gates',()=>{
 const s=read('./fixtures/m142-counselor-administration.sql'),r=read('../scripts/m077-local-postgrest-smoke.ps1');
 assert.match(s,/old_rev<>p_expected/);assert.match(s,/insert into public\.m142_counselor_admin_audits/);
 assert.ok(r.indexOf('M-141 PASS:')<r.indexOf('M-142A PASS:'));
 assert.match(r,/m142-counselor-administration-postgrest\.test\.mjs/);
 assert.equal(JSON.parse(read('./fixtures/m095-source-writer-cutover-gates.json')).activateWriters,false);
 assert.equal(JSON.parse(read('./fixtures/m090-archive-security-release-gates.json')).productionReady,false);
});
