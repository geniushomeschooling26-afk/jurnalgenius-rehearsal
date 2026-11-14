// M-144A4-S1: read-only source audit. No network, hosted credentials or mutations.
// A passing audit explicitly does NOT authorize hosted staging or writers.
import {readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {join} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {isDeepStrictEqual} from 'node:util';
import {reviewM144A} from './m144a-staging-preflight.mjs';
import {academicConsentConfig,SUPABASE_AUTH_ORIGIN,ACADEMIC_PREVIEW_ORIGIN,CONSENT_PATH,LOGIN_PATH,CALLBACK_PATH} from '../src/features/admin/auth/supabaseAcademicConsent.js';
const ROOT=fileURLToPath(new URL('../',import.meta.url));
const BASELINE='f3b157eab99a2df1807330da841e5382ce89ba85';
const EVIDENCE='3905083f94d638fe4a5706229cec55187d43c809';
const FIXTURE='tests/fixtures/m144a4-hosted-auth-readiness.json';
const check=(ok,code)=>{if(!ok)throw Error('M144A4_'+code);};
const eq=isDeepStrictEqual;
const keys=(v,expected)=>v!==null&&typeof v==='object'&&!Array.isArray(v)&&eq(Object.keys(v).sort(),expected.slice().sort());
const P='https://jbalmcdlclnipljkurpe.supabase.co', A='https://jurnalgenius-git-fea-f30501-geniushomeschooling26-afks-projects.vercel.app', I=P+'/auth/v1';
const PROTECTED=Object.freeze({
  "server": "d068a31e2434e1f0c48ca5e2cd55409d6de918dd",
  "src": "893d57491ff192dc016267e45b1b39becb3e3043",
  "db": "c00fc2cd05538c70b012fefa94d61cfa999a6453",
  "supabase": "c3681e4a1ed8b477c2538f0bd7d6cb7e0b2ca0d9",
  "package.json": "24f70d64ea608ad4863e625e2e6d18fdcac583ef",
  "package-lock.json": "20d599cb8de9b8be55e4a9d395e8a3c66e656d37",
  "vercel.json": "275405097757ae220f3a3bbed8d2d110cda30883",
  "vite.config.js": "2d2b794299ad841946a9e44a9209780f249d09dc",
  ".github/workflows/m144a3s2a-sdk-candidate.yml": "430219b9cfd8178113a8fca10c6bca172f144ef2",
  ".github/workflows/m144a3s3-real-auth.yml": "8769ddc6884f75b7bf19a6a0d11c99c91c905a64",
  ".github/workflows/m126-disposable-verification.yml": "d01425037639c99fac2d6ab1629baf4d91d5351c",
  "scripts/m139-dependency-security.mjs": "bd0ed0915d35c0d0790744261caaaeaf519b6100",
  "scripts/m144a-staging-preflight.mjs": "fa60b4da3bb0cc872b1641d6000a979f85758a47",
  "scripts/m144a3s3-live.sh": "a009e9eaeb988956abcec2daf0e39260d7e9ac5b",
  "scripts/m144a3s3-live.mjs": "28eaa2b02c8141d58f97761e7dbc73b76c2ee064",
  "scripts/m144a3s3f-browser.mjs": "e0cb705afc7293cfcb5f8b37b88122919ad94ec5",
  "scripts/m144a3s3f-image-lock.mjs": "e4946ce417186736766f83ec59912e989932bec0",
  "tests/fixtures/m144a3s3f-image-lock.json": "f490f6b51538ade5bbe53f878939a469e9d9b8ab",
  "tests/fixtures/m144a3s3f-playwright": "9e86fe0800216b83c84ef4973e085b0d7a22b58e",
  "tests/fixtures/m090-archive-security-release-gates.json": "952c5943f4e4860dc530d15d7a9758bb79d8038f",
  "tests/fixtures/m095-source-writer-cutover-gates.json": "15de7610e26a6cff4f845f16bb4a5c0b9f48abc0"
});
const GATES=Object.freeze(["renewed_metadata_only_authorization","target_project_identity_and_isolation","exact_preview_origin_and_deployment_isolation","hosted_oauth_registration_and_settings","discovery_rs256_jwks_and_rotation","frontend_server_config_alignment","synthetic_admin_provisioning_and_directory_mapping","baseline_and_candidate_db_readiness","api_role_acl_rls_and_exposure","auth_only_landing_and_writer_isolation","hosted_real_login_repeat_and_negative_acceptance","teacher_counselor_staging_regression","rollback_recovery_and_operator_review"]);
const OFF=Object.freeze(["JG_STAFF_MASTER_CUTOVER","JG_STAFF_STUDENT_CUTOVER","JG_STAFF_STUDENT_MUTATION_MODE","JG_STAFF_STUDENT_UI_BOOTSTRAP_MODE","JG_STAFF_STUDENT_READ_MODE","JG_STAFF_STUDENT_LIST_MODE","JG_STAFF_DB_CONTRACT","JG_TEACHER_JOURNAL_MODE","JG_STAFF_REPORT_MODE","JG_TEACHER_ADMIN_MODE","JG_LEGACY_CLOSURE_MODE"]);
const FLAG_NAMES=["stagingReady","productionReady","activateWriters","approvedHostedDeployment","hostedConfigurationChanged"];
const BLOCKERS=["P0_HOSTED_AUTHORIZATION_AND_METADATA","P0_AUTH_ONLY_LANDING_COUPLED_TO_MUTATION","P0_M138_HOSTED_DATABASE_ACCEPTANCE","P0_EXACT_HOSTED_ISSUER_BINDING"];
const SERVER_EXACT=Object.freeze({
  "VERCEL_ENV": "preview",
  "SUPABASE_URL": "https://jbalmcdlclnipljkurpe.supabase.co",
  "JG_STAFF_OIDC_MODE": "preview",
  "JG_STAFF_OIDC_REPEAT_CONSENT_MODE": "preview",
  "JG_STAFF_OIDC_APP_ORIGIN": "https://jurnalgenius-git-fea-f30501-geniushomeschooling26-afks-projects.vercel.app",
  "JG_STAFF_OIDC_ISSUER": "https://jbalmcdlclnipljkurpe.supabase.co/auth/v1",
  "JG_STAFF_OIDC_AUTHORIZATION_ENDPOINT": "https://jbalmcdlclnipljkurpe.supabase.co/auth/v1/oauth/authorize",
  "JG_STAFF_OIDC_TOKEN_ENDPOINT": "https://jbalmcdlclnipljkurpe.supabase.co/auth/v1/oauth/token"
});
const SERVER_BINDINGS=Object.freeze({
  "JG_STAFF_OIDC_CLIENT_ID": "same_registered_public_client_as_browser",
  "JG_STAFF_OIDC_PINNED_JWKS_JSON": "reviewed_public_rs256_jwks_server_pin",
  "SUPABASE_SECRET_KEY": "server_only_presence_and_staging_binding_no_value",
  "JG_STAFF_MASTER_CSRF_SECRET": "server_only_presence_and_minimum_32_chars_no_value"
});
const BROWSER_EXACT=Object.freeze({
  "VITE_JG_ACADEMIC_AUTH_UI_MODE": "preview",
  "VITE_JG_STAFF_OIDC_UI_MODE": "preview",
  "VITE_JG_STAFF_STUDENT_UI_MODE": "preview",
  "VITE_JG_ACADEMIC_REPEAT_CONSENT_MODE": "preview",
  "VITE_JG_ACADEMIC_AUTH_PROVIDER": "https://jbalmcdlclnipljkurpe.supabase.co",
  "VITE_JG_ACADEMIC_AUTH_APP_ORIGIN": "https://jurnalgenius-git-fea-f30501-geniushomeschooling26-afks-projects.vercel.app"
});
const BROWSER_BINDINGS=Object.freeze({
  "VITE_JG_ACADEMIC_AUTH_CLIENT_ID": "same_registered_public_client_as_server",
  "VITE_JG_ACADEMIC_AUTH_PUBLISHABLE_KEY": "staging_publishable_key_only_no_value"
});
const OAUTH=Object.freeze({
  "siteUrl": "https://jurnalgenius-git-fea-f30501-geniushomeschooling26-afks-projects.vercel.app",
  "authorizationPath": "/oauth/consent",
  "loginPath": "/auth/staff-login",
  "issuer": "https://jbalmcdlclnipljkurpe.supabase.co/auth/v1",
  "authorizationEndpoint": "https://jbalmcdlclnipljkurpe.supabase.co/auth/v1/oauth/authorize",
  "tokenEndpoint": "https://jbalmcdlclnipljkurpe.supabase.co/auth/v1/oauth/token",
  "jwksEndpoint": "https://jbalmcdlclnipljkurpe.supabase.co/auth/v1/.well-known/jwks.json",
  "oidcDiscoveryEndpoint": "https://jbalmcdlclnipljkurpe.supabase.co/auth/v1/.well-known/openid-configuration",
  "oauthMetadataEndpoint": "https://jbalmcdlclnipljkurpe.supabase.co/.well-known/oauth-authorization-server/auth/v1",
  "redirectUris": [
    "https://jurnalgenius-git-fea-f30501-geniushomeschooling26-afks-projects.vercel.app/api/admin/staff-oidc/callback"
  ],
  "clientType": "public",
  "tokenEndpointAuthMethod": "none",
  "grantType": "authorization_code",
  "responseType": "code",
  "scope": "openid",
  "pkceMethod": "S256",
  "idTokenSigningAlgorithm": "RS256",
  "nonceRequired": true,
  "dynamicRegistration": false,
  "signupPolicy": "restricted_synthetic_admin_only"
});
export function validateReadinessPlan(p){
 check(keys(p,['milestone','scope','decision','baseline','target','oauthPlan','environmentPlan','authorization','hostedChecks','blockers','flags','protectedObjects']),'PLAN_SCHEMA');
 check(p.milestone==='M-144A4-S1'&&p.scope==='source_only'&&p.decision==='BLOCKED','SCOPE');
 check(eq(p.baseline,{testedCommit:BASELINE,evidenceCommit:EVIDENCE,runs:{sdk:43549220646,realAuth:43549220599,regression:43549220629},jobsPassed:8}),'BASELINE');
 check(eq(p.target,{stagingRef:'jbalmcdlclnipljkurpe',productionExcludedRef:'qsrkbfxhlhmwsekwcxkx',providerOrigin:P,previewOrigin:A,verifiedCurrentHostedIdentity:false,verifiedPreviewBinding:false}),'TARGET');
 check(SUPABASE_AUTH_ORIGIN===P&&ACADEMIC_PREVIEW_ORIGIN===A&&CONSENT_PATH==='/oauth/consent'&&LOGIN_PATH==='/auth/staff-login'&&CALLBACK_PATH==='/api/admin/staff-oidc/callback','SOURCE_ORIGINS');
 check(eq(p.oauthPlan,OAUTH),'OAUTH_PLAN');
 check(keys(p.environmentPlan,['applied','scope','serverExact','serverBindings','browserExact','browserBindings','mustRemainUnset']),'ENV_SCHEMA');
 const e=p.environmentPlan;
 check(e.applied===false&&e.scope==='exact_staging_preview_only'&&eq(e.serverExact,SERVER_EXACT)&&eq(e.serverBindings,SERVER_BINDINGS)&&eq(e.browserExact,BROWSER_EXACT)&&eq(e.browserBindings,BROWSER_BINDINGS)&&eq(e.mustRemainUnset,OFF),'ENV_PLAN');
 check(keys(p.authorization,['owner','securityReviewer','stagingOperator','authorizedWindow','evidence'])&&Object.values(p.authorization).every(v=>v===null),'AUTHORIZATION');
 check(Array.isArray(p.hostedChecks)&&p.hostedChecks.length===GATES.length&&p.hostedChecks.every((g,i)=>keys(g,['id','verified','evidence'])&&g.id===GATES[i]&&g.verified===false&&g.evidence===null),'HOSTED_GATES');
 check(Array.isArray(p.blockers)&&p.blockers.length===BLOCKERS.length&&p.blockers.every((b,i)=>keys(b,['id','status'])&&b.id===BLOCKERS[i]&&b.status==='open'),'OPEN_BLOCKERS');
 check(keys(p.flags,FLAG_NAMES)&&FLAG_NAMES.every(k=>p.flags[k]===false),'RELEASE_FLAGS');
 check(eq(p.protectedObjects,PROTECTED),'PROTECTED_MANIFEST');
 return true;
}
// No secrets: use intentionally synthetic client ID and publishable-shaped marker only.
export function verifyBrowserContract(){
 const synthetic={...BROWSER_EXACT,VITE_JG_ACADEMIC_AUTH_CLIENT_ID:'synthetic-client-a4',VITE_JG_ACADEMIC_AUTH_PUBLISHABLE_KEY:'sb_publishable_'+'S'.repeat(24)};
 const config=academicConsentConfig(synthetic,A);
 check(config?.origin===A&&config.provider===P&&config.callback===A+CALLBACK_PATH&&config.clientId===synthetic.VITE_JG_ACADEMIC_AUTH_CLIENT_ID&&config.repeatConsent===true,'BROWSER_MATCH');
 check(academicConsentConfig({},A)===null,'DEFAULT_OFF');
 for(const k of ['VITE_JG_ACADEMIC_AUTH_UI_MODE','VITE_JG_STAFF_OIDC_UI_MODE','VITE_JG_STAFF_STUDENT_UI_MODE']){
  const changed={...synthetic};delete changed[k];check(academicConsentConfig(changed,A)===null,'FLAG_OFF');
 }
 const legacy={...synthetic};delete legacy.VITE_JG_ACADEMIC_REPEAT_CONSENT_MODE;
 check(academicConsentConfig(legacy,A)?.repeatConsent!==true,'REPEAT_OFF');
 check(academicConsentConfig(synthetic,'https://wrong.example.invalid')===null,'WRONG_ORIGIN');
 check(academicConsentConfig({...synthetic,VITE_JG_ACADEMIC_AUTH_PROVIDER:'https://wrong.example.invalid'},A)===null,'WRONG_PROVIDER');
 check(academicConsentConfig({...synthetic,VITE_JG_ACADEMIC_AUTH_PUBLISHABLE_KEY:'synthetic-nonpublishable'},A)===null,'KEY_CLASS');
 return true;
}
export function verifyProtectedObjects(root=ROOT,readObject=(ref,p)=>execFileSync('git',['-C',root,'rev-parse',ref+':'+p],{encoding:'utf8',stdio:['ignore','pipe','ignore']}).trim()){
 for(const [p,id] of Object.entries(PROTECTED)){
  check(readObject(BASELINE,p)===id&&readObject('HEAD',p)===id,'PROTECTED_DRIFT');
 }
 return Object.keys(PROTECTED).length;
}
export function verifyOpenSourceBlockers(root=ROOT,read=p=>readFileSync(join(root,p),'utf8')){
 const callback=read('server/api/_lib/staffOidcPreviewRoutes.js');
 const bootstrap=read('server/api/_lib/staffStudentBootstrapM130.js');
 const identity=read('server/api/_lib/staffIdentityVerification.js');
 // Observe, don't work around, the existing landing/bootstrapping dependency.
 check(callback.includes("const STAFF_LANDING='/staff-preview/students'")&&bootstrap.includes("JG_STAFF_STUDENT_MUTATION_MODE!=='preview'"),'LANDING_REVIEW_CHANGED');
 check(callback.includes("env.SUPABASE_URL!==PREVIEW_SUPABASE")&&callback.includes("authorization.origin!==issuer.origin")&&callback.includes("token.origin!==issuer.origin")&&identity.includes("header.alg!=='RS256'"),'ISSUER_REVIEW_CHANGED');
 const metadata=read('docs/counselor-reports/m144a-hosted-metadata-evidence.md');
 check(metadata.includes('No reviewed candidate role/schema or m143 public RPC installed')&&metadata.includes('renew before later hosted inspection'),'HISTORICAL_EVIDENCE');
 return true;
}
export function reviewM144A4(root=ROOT){
 const plan=JSON.parse(readFileSync(join(root,FIXTURE),'utf8'));
 validateReadinessPlan(plan);
 const protectedCount=verifyProtectedObjects(root);
 verifyBrowserContract();
 verifyOpenSourceBlockers(root);
 const prior=reviewM144A(root);
 check(prior.decision==='BLOCKED'&&prior.stagingReady===false&&prior.productionReady===false&&prior.activateWriters===false&&prior.approvedHostedDeployment===false&&prior.hostedGates===0,'PRIOR_RELEASE_GATE');
 return {milestone:plan.milestone,auditStatus:'PASS_SOURCE_ONLY_READINESS',decision:'BLOCKED',scope:plan.scope,verifiedRehearsalCommit:BASELINE,protectedObjects:protectedCount,hostedChecksVerified:0,hostedChecksTotal:GATES.length,openBlockers:BLOCKERS,priorHostedGates:prior.hostedGates,priorHostedGatesTotal:prior.hostedGatesTotal,...plan.flags,next:'auth_only_landing_and_exact_issuer_rehearsal_before_hosted_authorization'};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 try{
  const args=process.argv.slice(2);
  check(args.length===0||args.length===1&&args[0]==='--require-ready','ARGUMENT');
  console.log(JSON.stringify(reviewM144A4(),null,2));
  if(args.length)process.exitCode=2;
 }catch(e){console.error('M144A4_READINESS_FAILED: '+(String(e.message).startsWith('M144A4_')?e.message:'SOURCE_AUDIT_UNAVAILABLE'));process.exitCode=1;}
}
