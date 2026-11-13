// M-131 source-only guardrails for a real Chromium E2E job.
// Browser runtime MUST be separately observed on GitHub Actions.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=p=>readFileSync(new URL(p,import.meta.url),'utf8');

test('M-131 Chromium fixture is loopback TLS only and never uses real school Supabase/IdP',()=>{
  const fixture=read('./m131-browser-fixture-server.mjs');
  const config=read('../playwright.m131.config.mjs');
  assert.match(fixture,/https\.createServer/);
  assert.match(fixture,/HOST='127\.0\.0\.1'/);
  assert.match(fixture,/JG_M131_LOCAL_FIXTURE!=='synthetic-only'/);
  assert.match(fixture,/process\.env\.SUPABASE_URL/);
  assert.match(fixture,/process\.env\.SUPABASE_SECRET_KEY/);
  assert.match(fixture,/process\.env\.PGPASSWORD/);
  assert.match(fixture,/STAFF_COOKIE\+'='\+TOKEN/);
  assert.match(fixture,/HttpOnly; Secure; SameSite=Strict/);
  assert.match(config,/https:\/\/127\.0\.0\.1:4173/);
  assert.match(config,/ignoreHTTPSErrors:true/);
  assert.match(fixture,/executePreviewStaffStudentM130Bootstrap/);
  assert.match(fixture,/executePreviewStaffStudentM129List/);
  assert.match(fixture,/executePreviewStaffStudentM128Read/);
  assert.match(fixture,/executePreviewStaffStudentM127Mutation/);
  assert.doesNotMatch(fixture,/createClient\(|supabase\.from\(|postgres:\/\//);
});

test('M-131 real browser scenarios cover disabled build, pagination, revision, revocation and mobile',()=>{
  const locked=read('./m131-browser-disabled.spec.mjs');
  const browser=read('./m131-browser.spec.mjs');
  assert.match(locked,/makes zero student API calls/);
  assert.match(locked,/Navigasi siswa belum diaktifkan/);
  assert.match(browser,/Siswa Rahasia Tanpa Izin/);
  assert.match(browser,/Halaman 2/);
  assert.match(browser,/bump.*studentId/);
  assert.match(browser,/expire/);
  assert.match(browser,/revoke/);
  assert.match(browser,/missing CSRF|absent CSRF/i);
  assert.match(browser,/mobile/);
  assert.match(browser,/keyboard\.press\('Enter'\)/);
  assert.match(browser,/httpOnly/);
  assert.match(browser,/secure/);
  assert.match(browser,/writes.*toBe\(0\)/);
  assert.equal((browser.match(/^test\('/gm)||[]).length,7);
  assert.equal((locked.match(/^test\('/gm)||[]).length,1);
});

test('M-131 Actions verifies two actual Chromium builds, offline and isolated Docker',()=>{
  const workflow=read('../.github/workflows/m126-disposable-verification.yml');
  assert.match(workflow,/M-131 Browser E2E Verification/);
  assert.match(workflow,/browser-e2e:/);
  assert.match(workflow,/playwright install --with-deps chromium/);
  assert.match(workflow,/JG_M131_LOCAL_FIXTURE/);
  assert.match(workflow,/m131-browser-disabled\.spec\.mjs/);
  assert.match(workflow,/m131-browser\.spec\.mjs/);
  assert.match(workflow,/VITE_JG_STAFF_STUDENT_UI_MODE=preview npm run build/);
  assert.match(workflow,/npm run qa:offline/);
  assert.match(workflow,/m077-local-postgrest-smoke\.ps1/);
  assert.doesNotMatch(workflow,/secrets\.|SUPABASE_ACCESS_TOKEN|VERCEL_TOKEN|supabase db push/);
  const pkg=JSON.parse(read('../package.json'));
  assert.match(pkg.scripts['qa:offline'],/m131-browser-contract\.test\.mjs/);
});

test('M-131 source routes and live release manifests stay isolated',()=>{
  const entry=read('../src/main.jsx');
  const ui=read('../src/features/admin/students/StaffStudentPreviewPage.jsx');
  const client=read('../src/features/admin/students/staffStudentPreviewApi.js');
  const fixture=read('./m131-browser-fixture-server.mjs');
  assert.match(entry,/pathname === '\/staff-preview\/students'/);
  assert.match(ui,/VITE_JG_STAFF_STUDENT_UI_MODE!=='preview'/);
  assert.doesNotMatch(ui,/adminStudentApi|useAdminSession|requireAdminSession/);
  assert.doesNotMatch(client,/localStorage|sessionStorage|document\.cookie/);
  assert.equal(client.split('ctx.fetchImpl.call(globalThis,').length-1,4);
  assert.match(fixture,/__m131\/session/);
  assert.match(fixture,/__m131\/control/);
  assert.doesNotMatch(entry,/__m131\//);
  const writer=JSON.parse(read('./fixtures/m095-source-writer-cutover-gates.json'));
  const archive=JSON.parse(read('./fixtures/m090-archive-security-release-gates.json'));
  assert.equal(writer.productionReady,false);
  assert.equal(writer.activateWriters,false);
  assert.equal(writer.surfaceGates.filter(x=>x.productionApproved).length,0);
  assert.equal(archive.productionReady,false);
  assert.equal(Object.values(archive.releaseGates).filter(Boolean).length,0);
});

test('M-131 runbook preserves test-only limits and explicit unapproved rollout',()=>{
  const doc=read('../docs/counselor-reports/m131-browser-e2e-staff-sessions.md');
  assert.match(doc,/Chromium/);
  assert.match(doc,/synthetic-only/);
  assert.match(doc,/real (?:school )?IdP|IdP sekolah|real OIDC/);
  assert.match(doc,/Production.*BLOCKED/);
  assert.match(doc,/0\/10/);
  assert.match(doc,/0\/14/);
});
