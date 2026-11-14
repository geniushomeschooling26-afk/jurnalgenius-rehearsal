import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {reviewStaging} from '../scripts/m132-staging-readiness.mjs';
const read=p=>readFileSync(new URL(p,import.meta.url),'utf8');
const plan=JSON.parse(read('./fixtures/m132-staging-readiness-review.json'));

test('M-132 audit records eight blockers and is not a staging/production approval',()=>{
  const r=reviewStaging();
  assert.equal(r.auditStatus,'PASS_REVIEW_ONLY');
  assert.equal(r.decision,'BLOCKED');
  assert.equal(r.blockerCount,8);
  assert.equal(r.blockers.filter(x=>x.state==='source_observed').length,2);
  assert.equal(r.blockers.filter(x=>x.state==='source_remediated_hosted_pending').length,5);
  assert.equal(r.blockers.filter(x=>x.state==='not_verified_hosted').length,1);
  assert.equal(r.stagingReady,false);
  assert.equal(r.productionReady,false);
  assert.equal(r.activateWriters,false);
  assert.deepEqual([r.writerApprovals,r.writerTotal,r.archiveApprovals,r.archiveTotal],[0,10,0,14]);
});

test('M-132 records router, student bootstrap and strict limiter remediation; migrations remain',()=>{
  const r=reviewStaging();
  assert.deepEqual(r.observations.missingRoutes,[]);
  assert.equal(r.observations.missingStrictRateLimit.length,0);
  assert.equal(r.observations.missingMigrations.length,8);
  assert.ok(r.blockers.some(x=>x.id==='STUDENT_BOOTSTRAP_SCOPE'));
  assert.ok(r.blockers.some(x=>x.id==='OIDC_HANDOFF'));
});

test('M-132 rollback cannot reopen legacy raw writers and has no deployment step',()=>{
  assert.equal(plan.rollback.mode,'deny_first');
  assert.equal(plan.rollback.steps.length,5);
  for(const forbidden of ['unset_all_flags_as_rollback','restore_legacy_raw_dml',
    'copy_docker_fixture_to_hosted','auto_enable_production','publish_parent_reports'])
    assert.ok(plan.rollback.forbidden.includes(forbidden));
  assert.equal(plan.phases.length,4);
  assert.ok(plan.phases.every(x=>x.mayDeploy===false));
  assert.ok(Object.values(plan.approvals).every(x=>x===null));
});

test('M-132 CLI audit succeeds as review only and readiness exits 2 while blocked',()=>{
  const file=fileURLToPath(new URL('../scripts/m132-staging-readiness.mjs',import.meta.url));
  for(const [args,status] of [[['--json'],0],[['--require-ready'],2],[['--unknown'],1]]){
    const result=spawnSync(process.execPath,[file,...args],{encoding:'utf8',env:{...process.env}});
    assert.equal(result.status,status,result.stderr);
    if(status!==1)assert.equal(JSON.parse(result.stdout).decision,'BLOCKED');
    else assert.match(result.stderr,/M132_REVIEW_DRIFT_ARGUMENT/);
  }
});

test('M-132 report reads only repository files, never credentials, network or deployment tools',()=>{
  const source=read('../scripts/m132-staging-readiness.mjs');
  assert.ok(source.includes('readFileSync'));
  assert.doesNotMatch(source,/process\.env|globalThis\.fetch|https\.request|child_process|execSync|spawnSync|writeFileSync/);
  assert.doesNotMatch(source,/SUPABASE_SECRET_KEY|VERCEL_TOKEN|SUPABASE_ACCESS_TOKEN/);
  const workflow=read('../.github/workflows/m126-disposable-verification.yml');
  assert.ok(workflow.includes('npm run audit:staging'));
  assert.ok(workflow.includes('tests/m132-staging-readiness.test.mjs'));
  assert.ok(workflow.includes('M-131 Browser E2E Verification'));
  assert.doesNotMatch(workflow,/secrets\.|supabase db push|vercel deploy/);
});

test('M-132 audit and runbook preserve full previous regressions and blocked hosted authorization',()=>{
  const doc=read('../docs/counselor-reports/m132-staging-readiness-security-review.md');
  const pkg=JSON.parse(read('../package.json'));
  assert.ok(pkg.scripts['qa:offline'].includes('tests/m131-browser-contract.test.mjs'));
  assert.ok(pkg.scripts['qa:offline'].includes('tests/m132-staging-readiness.test.mjs'));
  assert.equal(pkg.scripts['audit:staging'],'node scripts/m132-staging-readiness.mjs');
  assert.match(doc,/Production.*BLOCKED/);
  assert.match(doc,/0\/10/);assert.match(doc,/0\/14/);
  for(const blocker of plan.blockers)assert.ok(doc.includes(blocker.id),blocker.id);
  assert.match(doc,/submitted.*parent.*draft/i);
  assert.match(doc,/deny-first/i);
});


test('M-132 successor requires both fixed landings and the mode-bound auth-only contract',()=>{
  const r=reviewStaging();
  const oidc=read('../server/api/_lib/staffOidcPreviewRoutes.js');
  const ui=read('../src/main.jsx');
  assert.ok(oidc.includes('trusted.appOrigin+(authOnlyRequested(env)?AUTH_ONLY_LANDING:STAFF_LANDING)'));
  assert.ok(oidc.includes('!exactStaffOidcTarget(env,fixture,purpose)'));
  assert.ok(oidc.includes('!authOnlyRequestMatches(req,env)'));
  assert.ok(ui.includes('<AcademicSessionPage />')&&ui.includes('<StaffStudentPreviewPage />'));
  assert.equal(r.decision,'BLOCKED');
  assert.equal(r.activateWriters,false);
});
