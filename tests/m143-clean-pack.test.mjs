import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync,readdirSync} from 'node:fs';import {createHash} from 'node:crypto';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const manifest=JSON.parse(read('db/rehearsal/m143/manifest.json')),sql=read(manifest.pack[0].path);
test('M-143A exact fingerprint, reviewed partial pack outside deployment migration directory',()=>{
 assert.equal(manifest.status,'candidate_only_blocked');assert.equal(manifest.pack.length,13);
 for(const p of manifest.pack){const bytes=Buffer.from(read(p.path));assert.equal(createHash('sha1').update('blob '+bytes.length+'\0').update(bytes).digest('hex'),p.gitBlob);}
 assert.ok(manifest.pack.every(x=>x.path.startsWith('db/rehearsal/m143/')));
 assert.equal(readdirSync(new URL('../supabase/migrations/',import.meta.url)).filter(x=>x.endsWith('.sql')).length,14);
 assert.ok(manifest.scope.includes('atomic_archive_creation_export'));assert.ok(manifest.scope.includes('guarded_journal_create_replace'));
});
test('M-143A no fixture helpers or enrollment; closed gates and exact source backfill',()=>{
 assert.doesNotMatch(sql,/^\s*(?:begin;|commit;|notify pgrst)/mi);
 assert.doesNotMatch(sql,/pg_sleep|p_hold_ms|m\d{3}_test_|m049_synthetic_student_notes/i);
 assert.doesNotMatch(sql,/insert into (?:m042_audit_prototype\.staff_identities|public\.m049_staff_student_scopes|m140_counselor_private\.admin_scopes)\s*\(/i);
 assert.match(sql,/insert into public\.m059_student_write_gates\(student_id\) select id from public\.students/);
 assert.match(sql,/control values\(true,false\)/);assert.match(sql,/admin_control values\(true,false\)/);
 assert.doesNotMatch(sql,/create function public\.m047_issue_staff_session/i);
 assert.doesNotMatch(sql,/create function public\.m045_create_staff_oidc_attempt/i);
});
test('M-143A freeze all uncovered writers, keep production approvals closed',()=>{
 for(const table of manifest.legacyFreeze)assert.ok(sql.includes('public.'+table));
 assert.match(sql,/revoke execute on function public\.create_journal_from_payload/);
 assert.match(sql,/M143_LEGACY_AUTH_PRESENT/);
 for(const k of ['productionReady','stagingReady','activateWriters','approvedHostedDeployment'])assert.equal(manifest[k],false);
 assert.ok(Object.values(manifest.approvals).every(v=>v===null));
 const w=JSON.parse(read('tests/fixtures/m095-source-writer-cutover-gates.json')),a=JSON.parse(read('tests/fixtures/m090-archive-security-release-gates.json'));
 assert.equal(w.surfaceGates.filter(x=>x.productionApproved).length,0);assert.equal(Object.values(a.releaseGates).filter(Boolean).length,0);
});
test('M-143A independent isolated Docker runner proves late failure and historical equality',()=>{
 const r=read('scripts/m143-clean-rehearsal.sh'),wf=read('.github/workflows/m126-disposable-verification.yml');
 assert.match(r,/--network none/);assert.match(r,/--single-transaction/);assert.match(r,/M143_INJECTED_LATE_FAILURE/);assert.match(r,/start empty/);assert.match(r,/start upgrade/);assert.match(r,/snapshot/);
 assert.doesNotMatch(r,/tests\/fixtures\/.*\.sql/);assert.match(wf,/bash scripts\/m143-clean-rehearsal\.sh/);
});
