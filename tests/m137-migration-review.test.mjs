import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {reviewMigrationPlan} from '../scripts/m137-migration-review.mjs';
import {reviewDependencies,summarizeAudit} from '../scripts/m137-dependency-audit.mjs';
const read=p=>readFileSync(new URL(p,import.meta.url),'utf8');
const p=JSON.parse(read('./fixtures/m137-migration-privilege-review.json'));
const lock={lockfileVersion:3,packages:{'node_modules/demo':{version:'1.0.0',dev:true}}};
const empty={auditReportVersion:2,vulnerabilities:{},metadata:{vulnerabilities:{info:0,low:0,moderate:0,high:0,critical:0,total:0}}};
function advisory(){return {auditReportVersion:2,vulnerabilities:{demo:{name:'demo',severity:'high',isDirect:true,range:'<1.0.1',nodes:['node_modules/demo'],via:[{title:'Synthetic advisory',url:'https://example.invalid/advisory',range:'<1.0.1',severity:'high'}],fixAvailable:{name:'demo',version:'1.0.1',isSemVerMajor:false}}},metadata:{vulnerabilities:{info:0,low:0,moderate:0,high:1,critical:0,total:1}}};}
test('M-137 exact existing migrations and every SQL fixture fingerprint reviewed without claiming deployability',()=>{
  const r=reviewMigrationPlan();assert.equal(r.auditStatus,'PASS_REVIEW_ONLY');assert.equal(r.decision,'BLOCKED');
  assert.equal(r.inventoryCounts.existing_migration,14);
  assert.equal(Object.values(r.inventoryCounts).reduce((a,b)=>a+b,0),p.inventory.length);
  assert.ok(r.inventoryCounts.mixed_fixture_split_required>0);
  assert.equal(r.productionReady,false);assert.equal(r.activateWriters,false);
  assert.deepEqual([r.writerApprovals,r.writerTotal,r.archiveApprovals,r.archiveTotal],[0,10,0,14]);
});
test('M-137 dependency order separates existing baseline, private auth, scopes, restricted owners, RPC, barrier and rehearsal',()=>{
  assert.deepEqual(reviewMigrationPlan().phases,['BASE','AUTH','SCOPES','RESTRICTED_OWNERS','GUARDED_RPCS','BARRIER','REHEARSAL','HOSTED_ACCEPTANCE']);
  assert.ok(p.rollback.forbidden.includes('restore_m047_invoker_grants'));assert.ok(p.rollback.forbidden.includes('copy_fixture_to_hosted'));
  assert.ok(p.inventory.find(x=>x.path.endsWith('m129-student-scoped-keyset-list.sql')).classification==='mixed_fixture_split_required');
  assert.ok(p.inventory.find(x=>x.path.endsWith('m136-student-maintenance-test-controls.sql')).classification==='historical_or_test_only');
});
test('M-137 detects all four revoked historical session RPCs and new M-138 replacement definitions',()=>{
  const r=reviewMigrationPlan();assert.equal(r.missingMigrations.length,17);
  assert.deepEqual(r.missingSql,['m117_lookup_active_staff_by_oidc_subject']);
  assert.equal(r.revokedSessionRpcs.length,4);assert.equal(r.replacementNames.length,6);
  assert.ok(r.findings.some(x=>x.id==='ATTEMPT_RAW_PRIVILEGES'));
  const source=read('../scripts/m137-migration-review.mjs');
  assert.doesNotMatch(source,/process\.env|globalThis\.fetch|child_process|writeFileSync/);
});
test('M-137 audit parser distinguishes locked dev node advisory from omit-dev report, never auto approves',()=>{
  const r=reviewDependencies(advisory(),empty,lock,1,0);
  assert.equal(r.full.total,1);assert.equal(r.runtime.total,0);
  assert.equal(r.full.vulnerabilities[0].nodes[0].version,'1.0.0');assert.equal(r.full.vulnerabilities[0].nodes[0].devOnly,true);
  assert.equal(r.full.vulnerabilities[0].fixAvailable.version,'1.0.1');assert.equal(r.automaticFixApplied,false);assert.equal(r.decision,'BLOCKED');
});
test('M-137 rejects malformed registry errors, count drift, unexpected exits, unlocked paths, and runtime-only advisory mismatch',()=>{
  for(const bad of [{},null,{...empty,error:{code:'E502'}},{...empty,auditReportVersion:1}])
    assert.throws(()=>summarizeAudit(bad,lock,'full',0),/M137_DEPENDENCY_REPORT_/);
  assert.throws(()=>summarizeAudit(advisory(),lock,'full',0),/AUDIT_EXIT_OR_COUNT/);
  assert.throws(()=>summarizeAudit(advisory(),{...lock,packages:{}},'full',1),/UNLOCKED_NODE/);
  assert.throws(()=>reviewDependencies(empty,advisory(),lock,0,1),/RUNTIME_SUBSET/);
});
test('M-137 read-only catalog and actual auth HTTP proof are wired into disposable runner; CLI readiness stays blocked',()=>{
  const sql=read('./m137-catalog-review.sql'),runner=read('../scripts/m077-local-postgrest-smoke.ps1'),wf=read('../.github/workflows/m126-disposable-verification.yml');
  assert.match(sql,/begin read only;/);assert.match(sql,/rollback;/);assert.match(sql,/has_any_column_privilege/);assert.match(sql,/aclexplode/);
  assert.match(sql,/M137_KNOWN_BLOCKERS/);assert.match(sql,/pg_has_role/);assert.match(sql,/m136_student_write_barrier/);
  assert.ok(runner.indexOf('M-122 PASS:')<runner.indexOf('M-137 PASS:'));
  assert.match(runner,/m137-auth-privilege-postgrest\.test\.mjs/);assert.match(read('./m137-auth-privilege-postgrest.test.mjs'),/M137_DISPOSABLE_INTERNAL_DOCKER_ONLY/);
  assert.match(wf,/npm audit --omit=dev --json/);assert.match(wf,/m137-dependency-audit\.mjs/);
  const file=fileURLToPath(new URL('../scripts/m137-migration-review.mjs',import.meta.url));
  const r=spawnSync(process.execPath,[file,'--require-ready'],{encoding:'utf8'});
  assert.equal(r.status,2,r.stderr);assert.equal(JSON.parse(r.stdout).decision,'BLOCKED');
});
