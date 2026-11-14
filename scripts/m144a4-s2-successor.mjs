// M-144A4-S2 successor: exact delta and reviewed blob IDs, not a relaxed S1 tree check.
import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {reviewM144A} from './m144a-staging-preflight.mjs';
const base='f236e0f0e9dd4ba0dfcbf05aefae58c27a99cba7';
const approved=Object.freeze({
  ".github/workflows/m126-disposable-verification.yml": "95c845e715af6ecaca0e50b0028f81135793a2cb",
  ".github/workflows/m144a3s2a-sdk-candidate.yml": "f1f308c07ac52daff5208774faee8d60fa6c98f4",
  ".github/workflows/m144a3s3-real-auth.yml": "0d0a0ae8e07e211347a2aa1afdbb65a069aaa38f",
  ".github/workflows/m144a4-hosted-auth-readiness.yml": "e769e48c337a797fda8581eb22fd7bd60a305cfc",
  ".github/workflows/m144a4-s2-auth-only.yml": "3aa70566780b143627aef3fac1dc857cc6b11dba",
  "docs/counselor-reports/m144a4-s2-auth-only.md": "149437f6522bd709ad8ef79e4073942a0998b185",
  "scripts/m132-staging-readiness.mjs": "1cafce9d3a5c2659f298212ebf679c1272f16c30",
  "scripts/m143-clean-rehearsal.sh": "fd3278f789eb72eb003d4960bfe4f966e696338b",
  "scripts/m144a3s3-live.mjs": "709009e97a41948ef38201be66b44b28b4d6c634",
  "scripts/m144a3s3f-browser.mjs": "5c3d84d6d405cb05e102d8fce7d41d055da31b7c",
  "server/api/_lib/staffOidcAuthOnlyM144A4.js": "4b4e855ffcefb1d542236dd5351b74e56ef685fb",
  "server/api/_lib/staffOidcPreviewRoutes.js": "b67f1a817b8de61ecd6776874cc8c4759452afeb",
  "server/api/admin/staff-student-bootstrap.js": "b232da6b626e4c23d2b2676b6039df9334894ab6",
  "server/api/admin/students.js": "7bcf8f690762e34f7b979e67bea67be6d8283a1a",
  "server/api/admin/students/[id].js": "8c7b02b981322e24d6c58398f8c6e05c207c4c99",
  "server/api/admin/students/[id]/status.js": "c85c7876bd6ad6b8ba7c85ea7ec99727fa15aab9",
  "server/api/router.js": "2478fc852d5745fc6a0365789d2206e7e4351826",
  "src/features/admin/auth/AcademicSessionPage.jsx": "0e3a6028822261a22a75558141ba77cb8b596a83",
  "src/features/admin/auth/academicAuthOnlyApi.js": "74f915871620b26f8a09feaf2c8f3a33a3a2f9d1",
  "src/features/admin/auth/supabaseAcademicConsent.js": "37157eaaca04ebc8ae373e0bfa3588672fa0629f",
  "src/main.jsx": "d7506a63eb94c5417e8f75b42b4289acce0ba8ae",
  "tests/fixtures/m137-migration-privilege-review.json": "3a89e836b5b7acdb88a7fd1f1d4a45bf4d76eeb6",
  "tests/fixtures/m138-auth-test-controls.sql": "dd3f6d57046cf1941e6347308999b0644cf8738a",
  "tests/m117-staff-oidc-preview-routes.test.mjs": "edccf839aeba1d035f59a40f7c89cc617c50c352",
  "tests/m118-staff-oidc-rate-failclosed.test.mjs": "1ae3bdc9061105fd8ca4ca0a986016271944ed06",
  "tests/m119-staff-oidc-negative-http.test.mjs": "7c3bffadf54d7243be5835005b8bc708ac7b6ccb",
  "tests/m120-oidc-to-master-session-integration.test.mjs": "20294e8fab391588378de9a8ddf4fcc189d7e78a",
  "tests/m131-browser-fixture-server.mjs": "7f73f77298fd2b94af69ba40c21624a44737d6db",
  "tests/m132-staging-readiness.test.mjs": "cb7e7707ce68a45bbb770889e70c41e49336d621",
  "tests/m133-staff-oidc-router.test.mjs": "8d15885b917206920214682706aa76e583962f00",
  "tests/m138-private-auth-postgrest.test.mjs": "d04e07c8af8d1d5d01cac3da3cc6395373d84690",
  "tests/m143h-browser-fixture-server.mjs": "e11f11ff6e69dedc0e6b0660d77c99c604fa6000",
  "tests/m143i-fullstack-server.mjs": "0ea28cd2e712e81c7481ce474f0a7d1cabfb122f",
  "tests/m144a3s3f-consent-binding.test.mjs": "40954f0f26582b91f22d74f941abd59a4935ace4",
  "tests/m144a4-s2-auth-only.test.mjs": "1504ad3b2c36a6ccd864032d964d1f063ecef712"
});
const self='scripts/m144a4-s2-successor.mjs';
const git=(...args)=>execFileSync('git',args,{encoding:'utf8'}).trim();
const allowed=[...Object.keys(approved),self].sort();
const actual=git('diff','--no-renames','--name-only',base,'HEAD').split('\n').filter(Boolean).sort();
if(JSON.stringify(actual)!==JSON.stringify(allowed))throw Error('M144A4_S2_UNREVIEWED_DELTA');
for(const [p,sha] of Object.entries(approved)){
 if(!/^[a-f0-9]{40}$/.test(sha)||git('rev-parse','HEAD:'+p)!==sha)throw Error('M144A4_S2_BLOB_DRIFT '+p);
}
const immutable=['scripts/m144a4-hosted-auth-readiness.mjs','tests/fixtures/m144a4-hosted-auth-readiness.json','tests/hosted-auth/m144a4-readiness.test.mjs','docs/counselor-reports/m144a4-hosted-auth-readiness.md','docs/counselor-reports/m144a3-s3g-final-candidate-regression.md','package.json','package-lock.json','db','supabase','vercel.json','tests/fixtures/m144a3s3f-image-lock.json','tests/fixtures/m144a3s3f-playwright'];
for(const p of immutable)if(git('rev-parse',base+':'+p)!==git('rev-parse','HEAD:'+p))throw Error('M144A4_S2_BASELINE_DRIFT '+p);
const result=reviewM144A();
if(result.decision!=='BLOCKED'||result.productionReady!==false||result.activateWriters!==false||result.stagingReady!==false||result.approvedHostedDeployment!==false||result.hostedGates!==0)throw Error('M144A4_S2_RELEASE_GATE_DRIFT');
const plan=JSON.parse(readFileSync('tests/fixtures/m144a4-hosted-auth-readiness.json','utf8'));
if(!Array.isArray(plan.hostedChecks)||plan.hostedChecks.length!==13||plan.hostedChecks.some(x=>x.verified!==false||x.evidence!==null)||Object.values(plan.flags).some(x=>x!==false))throw Error('M144A4_S2_HOSTED_EVIDENCE_DRIFT');
console.log(JSON.stringify({milestone:'M-144A4-S2',auditStatus:'PASS_CONTROLLED_SOURCE_DELTA',decision:'BLOCKED',baseline:base,candidate:git('rev-parse','HEAD'),changedFiles:actual.length,reviewedBlobIds:Object.keys(approved).length,immutableObjects:immutable.length,hostedChecksVerified:0,hostedChecksTotal:13,stagingReady:false,productionReady:false,activateWriters:false,approvedHostedDeployment:false,hostedConfigurationChanged:false},null,2));
