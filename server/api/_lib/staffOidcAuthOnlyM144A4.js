// M-144A4-S2: exact hosted provider + auth-only surface. No hosted activation.
export const AUTH_ONLY_LANDING='/staff-preview/session';
export const HOSTED_PROVIDER='https://jbalmcdlclnipljkurpe.supabase.co';
export const HOSTED_APP='https://jurnalgenius-git-fea-f30501-geniushomeschooling26-afks-projects.vercel.app';
const HOSTED_ISSUER=HOSTED_PROVIDER+'/auth/v1';
const HOSTED=Object.freeze({app:HOSTED_APP,issuer:HOSTED_ISSUER,authorization:HOSTED_ISSUER+'/oauth/authorize',token:HOSTED_ISSUER+'/oauth/token'});
const OFF=Object.freeze(['JG_STAFF_MASTER_CUTOVER','JG_STAFF_STUDENT_CUTOVER','JG_STAFF_STUDENT_MUTATION_MODE','JG_STAFF_STUDENT_UI_BOOTSTRAP_MODE','JG_STAFF_STUDENT_READ_MODE','JG_STAFF_STUDENT_LIST_MODE','JG_STAFF_DB_CONTRACT','JG_TEACHER_JOURNAL_MODE','JG_STAFF_REPORT_MODE','JG_TEACHER_ADMIN_MODE','JG_LEGACY_CLOSURE_MODE','JG_COUNSELOR_WRITE_MODE','JG_COUNSELOR_ADMIN_MODE','JG_STAFF_STUDENT_WRITE_BARRIER','JG_OPERATOR_HEALTH_MODE','VITE_JG_STAFF_STUDENT_UI_MODE','VITE_JG_TEACHER_ADMIN_UI_MODE','VITE_JG_CLEAN_REPORT_UI_MODE','VITE_JG_TEACHER_JOURNAL_UI_MODE','VITE_JG_COUNSELOR_ADMIN_UI_MODE','VITE_JG_COUNSELOR_UI_MODE']);
export function authOnlyRequested(e=process.env){return e?.JG_STAFF_OIDC_AUTH_ONLY_MODE!==undefined&&e.JG_STAFF_OIDC_AUTH_ONLY_MODE!=='';}
export function authOnlyReady(e){
 if(e?.JG_STAFF_OIDC_AUTH_ONLY_MODE!=='preview'||e.JG_STAFF_OIDC_REPEAT_CONSENT_MODE!=='preview'||e.VITE_JG_ACADEMIC_AUTH_ONLY_MODE!=='preview'||e.VITE_JG_ACADEMIC_AUTH_UI_MODE!=='preview'||e.VITE_JG_STAFF_OIDC_UI_MODE!=='preview'||e.VITE_JG_ACADEMIC_REPEAT_CONSENT_MODE!=='preview'||typeof e.JG_STAFF_OIDC_CLIENT_ID!=='string'||e.VITE_JG_ACADEMIC_AUTH_CLIENT_ID!==e.JG_STAFF_OIDC_CLIENT_ID||e.VITE_JG_ACADEMIC_AUTH_APP_ORIGIN!==e.JG_STAFF_OIDC_APP_ORIGIN||typeof e.VITE_JG_ACADEMIC_AUTH_PUBLISHABLE_KEY!=='string'||!/^sb_publishable_[A-Za-z0-9_-]{16,256}$/.test(e.VITE_JG_ACADEMIC_AUTH_PUBLISHABLE_KEY)||!OFF.every(k=>e[k]===undefined||e[k]===''))return false;
 try{return e.VITE_JG_ACADEMIC_AUTH_PROVIDER===new URL(e.JG_STAFF_OIDC_ISSUER).origin;}catch{return false;}
}
// Explicit header prevents an auth-only browser from trusting a legacy server proof.
export function authOnlyRequestMatches(req,e=process.env){
 const h=req?.headers?.['x-jg-staff-auth-only'];
 return authOnlyRequested(e)?h==='preview'&&req.headers?.['x-jg-staff-auth']==='preview':h===undefined;
}
export function denyAuthOnlyStudent(res,e=process.env){
 if(!authOnlyRequested(e))return false;
 res.setHeader('Cache-Control','no-store, private');
 res.status(503).json({success:false,error:{code:'M144A4_AUTH_ONLY_STUDENT_DISABLED'}});
 return true;
}
const AUTH_ROUTES=new Set(['admin/staff-oidc/start','admin/staff-oidc/callback','admin/staff-oidc/consent-binding','admin/staff-oidc/logout','admin/staff-oidc/logout-bootstrap']);
export function denyAuthOnlyAdmin(route,res,e=process.env){
 if(!authOnlyRequested(e)||typeof route!=='string'||!route.startsWith('admin/')||AUTH_ROUTES.has(route))return false;
 if(route==='admin/staff-student-bootstrap'||route==='admin/students'||route.startsWith('admin/students/'))return denyAuthOnlyStudent(res,e);
 res.setHeader('Cache-Control','no-store, private');
 res.status(503).json({success:false,error:{code:'M144A4_AUTH_ONLY_ADMIN_DISABLED'}});
 return true;
}
// Explicit dependency only, not HTTP or env selection. Exact CI loopback origins.
function fixtureContract(fixture,purpose){
 const e=process.env;
 if(e.GITHUB_ACTIONS!=='true'||e.GITHUB_REPOSITORY!=='geniushomeschooling26-afk/jurnalgenius-rehearsal'||
 ['VERCEL_ENV','VERCEL','VERCEL_TOKEN','SUPABASE_URL','SUPABASE_SECRET_KEY','SUPABASE_SERVICE_ROLE_KEY','SUPABASE_ACCESS_TOKEN','DATABASE_URL'].some(k=>e[k]))return null;
 if(fixture==='s3'&&typeof e.JG_S3_TMP==='string'&&e.JG_S3_TMP.startsWith('/tmp/')){
  const issuer='https://127.0.0.1:49173/auth/v1';
  return {app:'https://localhost:49174',issuer,authorization:issuer+'/oauth/authorize',token:issuer+'/oauth/token'};
 }
 if(fixture==='m131'&&e.JG_M131_LOCAL_FIXTURE==='synthetic-only'){
  const issuer='https://127.0.0.2:4174';
  return {app:'https://127.0.0.1:4173',issuer,authorization:issuer+'/authorize',token:issuer+'/token'};
 }
 // Historical clean-report/teacher logout fixtures do not implement an IdP.
 // They may only exercise the session logout endpoints, on fixed loopback origins.
 if(purpose==='logout'&&fixture==='m143h-logout'&&e.JG_M131_LOCAL_FIXTURE==='synthetic-only'){
  const app='https://127.0.0.1:4177',issuer=app+'/auth/v1';
  return {app,issuer,authorization:issuer+'/oauth/authorize',token:issuer+'/oauth/token',logoutOnly:true};
 }
 if(purpose==='logout'&&fixture==='m143i-logout'&&e.JG_M143_LOCAL_FIXTURE==='synthetic-only'&&e.JG_M143_TEST_BASE==='http://m143-rest:3001'&&/^[a-f0-9]{64}$/.test(e.JG_M143_JWT_SECRET||'')){
  const app='https://127.0.0.1:4178',issuer=app+'/auth/v1';
  return {app,issuer,authorization:issuer+'/oauth/authorize',token:issuer+'/oauth/token',logoutOnly:true};
 }
 return null;
}
export function exactStaffOidcTarget(env,fixture=null,purpose='authorization'){
 const target=fixture===null?HOSTED:fixtureContract(fixture,purpose);
 return Boolean(target&&(!target.logoutOnly||(!authOnlyRequested(env)&&!env?.VITE_JG_ACADEMIC_AUTH_ONLY_MODE))&&env?.SUPABASE_URL===HOSTED_PROVIDER&&env.JG_STAFF_OIDC_APP_ORIGIN===target.app&&env.JG_STAFF_OIDC_ISSUER===target.issuer&&env.JG_STAFF_OIDC_AUTHORIZATION_ENDPOINT===target.authorization&&env.JG_STAFF_OIDC_TOKEN_ENDPOINT===target.token&&(authOnlyRequested(env)?authOnlyReady(env):!env.VITE_JG_ACADEMIC_AUTH_ONLY_MODE));
}
