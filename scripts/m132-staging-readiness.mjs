// M-132 source-only review. No network, environment secrets, DB or deployment.
// A successful review is NOT release authorization. --require-ready denies.
import {readFileSync,readdirSync} from 'node:fs';
import {join} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';

const ROOT=fileURLToPath(new URL('../',import.meta.url));
const MANIFEST='tests/fixtures/m132-staging-readiness-review.json';
const M095='tests/fixtures/m095-source-writer-cutover-gates.json';
const M090='tests/fixtures/m090-archive-security-release-gates.json';
const M061='tests/fixtures/m061-source-writer-manifest.json';
const ROUTER='server/api/router.js';
const EXPECTED_IDS=['OIDC_ROUTER','OIDC_HANDOFF','STUDENT_BOOTSTRAP_SCOPE',
  'RATE_LIMIT_CONTRACT','ROLLBACK_LEGACY_FALLTHROUGH','MIGRATION_AND_PRIVILEGES',
  'LEGACY_SOURCE_AND_ARCHIVE','HOSTED_ACCEPTANCE'];

function check(value,code){
  if(!value)throw Error('M132_REVIEW_DRIFT_'+code);
}
export function reviewStaging(root=ROOT){
  const read=path=>readFileSync(join(root,path),'utf8');
  const json=path=>JSON.parse(read(path));
  const plan=json(MANIFEST),writers=json(M095),archive=json(M090),catalog=json(M061);
  check(plan.milestone==='M-132'&&plan.status==='review_only_blocked'
    &&plan.stagingReady===false&&plan.productionReady===false
    &&plan.activateWriters===false&&plan.approvedHostedDeployment===false,'MANIFEST');
  check(JSON.stringify(plan.blockers.map(x=>x.id))===JSON.stringify(EXPECTED_IDS),'BLOCKER_IDS');
  check(Object.values(plan.approvals).every(x=>x===null)
    &&Object.keys(plan.approvals).length===4,'APPROVAL');
  check(plan.phases.length===4&&plan.phases.every(p=>p.mayDeploy===false),'PHASE');
  check(writers.productionReady===false&&writers.activateWriters===false
    &&writers.surfaceGates.length===10&&writers.surfaceGates.every(g=>g.productionApproved===false),'WRITERS');
  check(archive.productionReady===false&&Object.keys(archive.releaseGates).length===14
    &&Object.values(archive.releaseGates).every(x=>x===false),'ARCHIVE');
  check(catalog.surfaces.length===10
    &&JSON.stringify(catalog.surfaces.map(x=>x.id).sort())===
      JSON.stringify(writers.surfaceGates.map(x=>x.id).sort()),'INVENTORY');
  for(const finding of plan.blockers){
    check(finding.priority==='P0'&&finding.evidence.length>0
      &&finding.acceptance.length>50,'FINDING_'+finding.id);
    for(const path of finding.evidence)check(read(path).length>0,'EVIDENCE_'+finding.id);
  }

  const router=read(ROUTER),vercel=json('vercel.json');
  const missingRoutes=['admin/staff-oidc/start','admin/staff-oidc/callback',
    'admin/staff-oidc/logout','admin/staff-master-bootstrap','admin/staff-oidc/logout-bootstrap']
    .filter(route=>!router.includes("['"+route+"',"));
  check(missingRoutes.length===0
    &&vercel.rewrites.some(r=>r.source==='/api/:route*'&&r.destination==='/api/index?route=:route*'),'ROUTER');
  const oidc=read('server/api/_lib/staffOidcPreviewRoutes.js');
  const ui=read('src/main.jsx');
  check(oidc.includes("const STAFF_LANDING='/staff-preview/students'")
    &&oidc.includes('trusted.appOrigin+(authOnlyRequested(env)?AUTH_ONLY_LANDING:STAFF_LANDING)')
    &&oidc.includes('!exactStaffOidcTarget(env,fixture,purpose)')
    &&oidc.includes('!authOnlyRequestMatches(req,env)')
    &&read('server/api/_lib/staffOidcAuthOnlyM144A4.js').includes("export const AUTH_ONLY_LANDING='/staff-preview/session'")
    &&ui.includes("'/staff-preview/session'")&&ui.includes('<AcademicSessionPage />')
    &&read('src/features/admin/auth/AcademicSessionPage.jsx').includes('logoutAuthOnlySession({env,location})')
    &&read('src/features/admin/auth/academicAuthOnlyApi.js').includes("'X-JG-Staff-Auth-Only':'preview'")
    &&oidc.includes('makeStaffLogoutCsrfToken')
    &&oidc.includes('JG_STAFF_MASTER_CSRF_SECRET')
    &&plan.blockers.slice(0,2).every(x=>x.state==='source_remediated_hosted_pending')
    &&ui.includes("'/staff-preview/students'")&&ui.includes('<AdminApp />'),'HANDOFF');

  const bootstrap=read('server/api/_lib/staffStudentBootstrapM130.js');
  const m121=read('tests/fixtures/m121-atomic-master-bootstrap.sql');
  const m134=read('tests/fixtures/m134-student-atomic-bootstrap.sql');
  check(bootstrap.includes('rpc/m134_student_bootstrap_for_staff')
    &&!bootstrap.includes('rpc/m121_master_bootstrap_for_staff')
    &&plan.blockers.find(x=>x.id==='STUDENT_BOOTSTRAP_SCOPE').state==='source_remediated_hosted_pending'
    &&m134.includes('for share of t,s;')
    &&m134.includes('t.auth_epoch=s.m047_auth_epoch')
    &&!m134.includes('public.m107_master_global_grants')
    &&m121.includes("g_teacher.grant_kind='manage'")
    &&m121.includes("g_subject.grant_kind='manage'")
    &&m121.includes('for share of t,s,g_teacher,g_subject'),'BOOTSTRAP_SCOPE');

  const limiter=read('server/api/_lib/rateLimit.js');
  const rateFiles=['staffStudentPreviewCutover.js','staffStudentMutationM127.js',
    'staffStudentReadM128.js','staffStudentListM129.js'];
  const missingStrict=rateFiles.filter(name=>{
    const source=read('server/api/_lib/'+name);
    return source.includes('await limiter(req,res,{')
      &&!source.includes('failClosed:true')&&!source.includes('failClosed: true');
  });
  check(limiter.includes('failClosed = false')
    &&limiter.includes("typeof result.allowed !== 'boolean'")
    &&missingStrict.length===0
    &&rateFiles.every(name=>{
      const source=read('server/api/_lib/'+name);
      return source.includes('await limiter(req,res,{')
        &&source.includes('failClosed:true')
        &&source.includes("allowed!==true||res.getHeader?.('X-RateLimit-Degraded')==='1'");
    })
    &&plan.blockers.find(x=>x.id==='RATE_LIMIT_CONTRACT').state==='source_remediated_hosted_pending','RATE_LIMIT');

  const studentRoutes=['server/api/admin/students.js',
    'server/api/admin/students/[id].js','server/api/admin/students/[id]/status.js'];
  check(studentRoutes.every(path=>{
    const source=read(path);
    return source.includes('studentWriteBarrierAllows()')
      &&source.includes('denyStudentWrite(res)')
      &&!/(createAdminStudent|updateAdminStudent|setAdminStudentActive)/.test(source);
  }),'LEGACY_ROUTE');
  const old=read('server/api/_lib/adminStudents.js');
  const barrier=read('server/api/_lib/studentWriteBarrierM136.js');
  const dbBarrier=read('tests/fixtures/m136-student-write-maintenance.sql');
  check(!/method: ['"](?:POST|PATCH|DELETE)['"]/.test(old)
    &&old.includes('retiredStudentWriter')
    &&barrier.includes("JG_STAFF_STUDENT_WRITE_BARRIER==='preview'")
    &&dbBarrier.includes('for share')
    &&dbBarrier.includes('values(true,false)')
    &&plan.blockers.find(x=>x.id==='ROLLBACK_LEGACY_FALLTHROUGH').state==='source_remediated_hosted_pending','LEGACY_RAW_DML');
  check(plan.rollback.mode==='deny_first'
    &&plan.rollback.forbidden.includes('unset_all_flags_as_rollback')
    &&plan.rollback.forbidden.includes('restore_legacy_raw_dml'),'ROLLBACK');

  const migrationNames=readdirSync(join(root,'supabase/migrations')).filter(x=>x.endsWith('.sql'));
  const migrationSql=migrationNames.map(name=>read('supabase/migrations/'+name)).join('\n');
  const requiredRpcs=['m045_create_staff_oidc_attempt','m047_issue_staff_session',
    'm121_master_bootstrap_for_staff','m124_guarded_student_create',
    'm126_guarded_student_mutate','m128_scoped_student_read','m129_scoped_student_list',
    'm134_student_bootstrap_for_staff'];
  const missingMigrations=requiredRpcs.filter(name=>!migrationSql.toLowerCase().includes(name));
  check(missingMigrations.length===requiredRpcs.length,'MIGRATION_BASELINE');
  const m129=read('tests/fixtures/m129-student-scoped-keyset-list.sql');
  check(m129.includes('m129_test_set_b_scope')&&!migrationSql.includes('m129_test_set_b_scope'),'FIXTURE_BOUNDARY');
  check(read(archive.observedRoute).includes('requireAcademicSession'),'ARCHIVE_ROUTE');
  check(plan.blockers.at(-1).state==='not_verified_hosted','HOSTED_PROOF');

  return {milestone:'M-132',auditStatus:'PASS_REVIEW_ONLY',decision:'BLOCKED',
    sourceReviewOnly:true,stagingReady:false,productionReady:false,activateWriters:false,
    writerApprovals:0,writerTotal:10,archiveApprovals:0,archiveTotal:14,
    blockerCount:plan.blockers.length,blockers:plan.blockers.map(({id,state,priority})=>({id,state,priority})),
    observations:{missingRoutes,missingStrictRateLimit:missingStrict,missingMigrations},
    priorTechnicalBaseline:plan.technicalBaseline};
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  try{
    const args=process.argv.slice(2);
    check(args.every(x=>['--json','--require-ready'].includes(x)),'ARGUMENT');
    const result=reviewStaging();
    console.log(JSON.stringify(result,null,2));
    // Deliberately report a successful audit without granting permission.
    // A pipeline explicitly requiring readiness receives nonzero on BLOCKED.
    if(args.includes('--require-ready'))process.exitCode=2;
  }catch(error){
    console.error('M132_AUDIT_FAILED: '+(String(error.message).startsWith('M132_REVIEW_DRIFT_')
      ?error.message:'SOURCE_REVIEW_UNAVAILABLE'));
    process.exitCode=1;
  }
}
