// M-090: source-only security readiness checks. No DB/network access.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const read=path=>readFileSync(new URL(path,import.meta.url),'utf8');
const gates=JSON.parse(read('./fixtures/m090-archive-security-release-gates.json'));
const route=read('../server/api/admin/report-draft-archives.js');
const sharedAuth=read('../server/api/_lib/academicAuth.js');
const individual=read('../server/api/_lib/staffIndividualSession.js');
const endpoint=read('../server/api/_lib/staffAcademicEndpointGuard.js');
const scope=read('../server/api/_lib/staffAcademicObjectScope.js');
const boundary=read('./fixtures/m089-restricted-archive-entrypoint.sql');

test('M-090 archive release gates remain explicitly fail-closed',()=>{
  assert.equal(gates.milestone,'M-090');
  assert.equal(gates.status,'review_only_not_activated');
  assert.equal(gates.productionReady,false);
  const values=Object.values(gates.releaseGates);
  assert.equal(values.length,14);
  assert.ok(values.every(x=>x===false),'M090_UNVERIFIED_RELEASE_GATE_MARKED_READY');
  assert.equal(gates.observedRoute,'server/api/admin/report-draft-archives.js');
  assert.equal(gates.observedRouteAuth,'requireAcademicSession');
  assert.ok(gates.nonGoals.some(x=>x.includes('No school authentication rollout')));
});

test('M-090 current archive API uses academic gate, not individual staff/object authorization',()=>{
  assert.match(route,/import \{ requireAcademicSession \} from/);
  assert.match(route,/if\(!requireAcademicSession\(req,res\)\)return/);
  assert.match(route,/createReportDraftArchive\(body\.studentId,body\.month\)/);
  assert.match(sharedAuth,/scope:'academic_admin'/);
  assert.doesNotMatch(route,/authorizeIndividualAcademicRequest|resolveStaffSession|staffSessionDigestFromRequest|makeAcademicObjectScopeStore/);
  assert.ok(!route.includes('m089_guarded_archive_boundary'));
});

test('M-090 individual staff session, endpoint and object guards remain dormant',()=>{
  assert.match(individual,/M-047: offline session helpers only/);
  assert.match(endpoint,/M-048: DISABLED academic endpoint guard/);
  assert.match(scope,/M-049 dormant CI-only adapter/);
  assert.match(endpoint,/Caller must enforce resource\/student-level access IN the DB transaction/);
  assert.match(scope,/authorization performed atomically inside the database write/);
  assert.deepEqual(gates.disabledPrototypes,[
    'server/api/_lib/staffIndividualSession.js',
    'server/api/_lib/staffAcademicEndpointGuard.js',
    'server/api/_lib/staffAcademicObjectScope.js',
  ]);
});

test('M-090 M-089 privileged definer is not misrepresented as individual staff authorization',()=>{
  assert.match(boundary,/CI-ONLY archive entrypoint privilege isolation/);
  assert.match(boundary,/SECURITY DEFINER owner is test postgres superuser/);
  assert.match(boundary,/security definer/i);
  assert.match(boundary,/from public,anon,authenticated/);
  assert.match(boundary,/to service_role/);
  const signature=boundary.match(/create function public\.m089_guarded_archive_boundary\(([^)]*)\)/)?.[1];
  assert.ok(signature);
  assert.doesNotMatch(signature,/session|actor|staff|role|scope|request_id/i);
  assert.match(boundary,/return public\.m088_archive_with_metadata_guard/);
  assert.match(gates.risk,/not an individual-staff or object authorization model/);
  assert.equal(gates.releaseGates.narrowlyOwnedDefinerWithReviewedRLS,false);
  assert.equal(gates.releaseGates.atomicStudentObjectAuthorization,false);
});

test('M-090 counselor submitted remains preview-only and QA includes readiness guard',()=>{
  const preview=read('../server/api/_lib/studentMonthlyPreview.js');
  const packageJson=JSON.parse(read('../package.json'));
  const doc=read('../docs/counselor-reports/m090-staff-authorization-release-readiness.md');
  assert.match(preview,/status=in\.\(submitted,verified\)/);
  assert.match(preview,/reportType:'internal_preview',finalized:false,issuable:false/);
  assert.match(packageJson.scripts['qa:offline'],/tests\/m090-archive-release-readiness\.test\.mjs/);
  assert.match(doc,/tidak.*Production/i);
  assert.match(doc,/tidak.*aktif/i);
  assert.equal(gates.releaseGates.explicitProductionApproval,false);
});
