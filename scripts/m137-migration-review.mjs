// M-137 repository-only review. No network, database, secret or deployment.
// This is an inventory/drift gate, not a SQL parser or migration generator.
import {readFileSync,readdirSync} from 'node:fs';
import {join} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
const ROOT=fileURLToPath(new URL('../',import.meta.url));
const PLAN='tests/fixtures/m137-migration-privilege-review.json';
const CANDIDATE_NAMES=['m045_create_staff_oidc_attempt','m045_consume_staff_oidc_attempt',
  'm047_issue_staff_session','m047_resolve_staff_session','m047_revoke_staff_session','m047_revoke_all_staff_sessions',
  'm117_lookup_active_staff_by_oidc_subject','m112_resolve_staff_session','m121_master_bootstrap_for_staff',
  'm116_master_list_for_staff','m113_master_write_with_row','m124_guarded_student_create',
  'm125_student_create_with_row','m126_guarded_student_mutate','m128_scoped_student_read',
  'm129_scoped_student_list','m134_student_bootstrap_for_staff'];
function check(ok,code){if(!ok)throw Error('M137_REVIEW_DRIFT_'+code);}
function blob(bytes){return createHash('sha1').update('blob '+bytes.length+'\0').update(bytes).digest('hex');}
export function reviewMigrationPlan(root=ROOT){
  const read=p=>readFileSync(join(root,p),'utf8'),json=p=>JSON.parse(read(p));
  const p=json(PLAN),w=json('tests/fixtures/m095-source-writer-cutover-gates.json'),a=json('tests/fixtures/m090-archive-security-release-gates.json');
  check(p.milestone==='M-137'&&p.status==='review_only_blocked'&&
    ['stagingReady','productionReady','activateWriters','approvedHostedDeployment'].every(k=>p[k]===false),'PLAN');
  check(w.productionReady===false&&w.activateWriters===false&&w.surfaceGates.length===10&&w.surfaceGates.every(g=>g.productionApproved===false),'WRITERS');
  check(a.productionReady===false&&Object.keys(a.releaseGates).length===14&&Object.values(a.releaseGates).every(v=>v===false),'ARCHIVE');
  const names=['supabase/migrations','tests/fixtures'].flatMap(dir=>readdirSync(join(root,dir))
    .filter(n=>dir==='supabase/migrations'?n.endsWith('.sql'):/^m.*\.sql$/.test(n)).map(n=>dir+'/'+n)).sort();
  check(JSON.stringify(p.inventory.map(x=>x.path).sort())===JSON.stringify(names),'INVENTORY');
  const classes=new Set(['existing_migration','design_reference_only','mixed_fixture_split_required','historical_or_test_only']);
  for(const e of p.inventory){
    check(classes.has(e.classification)&&((e.classification==='existing_migration')===e.path.startsWith('supabase/migrations/')),'CLASSIFICATION');
    check(blob(readFileSync(join(root,e.path)))===e.gitBlob,'SQL_FINGERPRINT_'+e.path);
  }
  const done=new Set();
  for(const phase of p.phases){
    check(!done.has(phase.id)&&phase.dependsOn.every(id=>done.has(id))&&phase.decision.length>50,'DEPENDENCY_ORDER');
    for(const path of phase.references)check(read(path).length>0,'REFERENCE');
    done.add(phase.id);
  }
  check(done.size===8&&done.has('HOSTED_ACCEPTANCE'),'PHASE_COUNT');
  check(p.findings.length===6&&p.findings.every(f=>f.priority==='P0'&&f.state!=='resolved'),'FINDINGS');
  for(const f of p.findings)for(const path of f.evidence)check(read(path).length>0,'FINDING_EVIDENCE');
  const sql=p.inventory.filter(x=>x.classification==='existing_migration').map(x=>read(x.path)).join('\n');
  const fixture=p.inventory.filter(x=>x.classification!=='existing_migration').map(x=>read(x.path)).join('\n');
  const defines=(s,n)=>new RegExp('\\bcreate\\s+(?:or\\s+replace\\s+)?function\\s+(?:public\\.)?'+n+'\\s*\\(','i').test(s);
  const missingMigrations=CANDIDATE_NAMES.filter(n=>!defines(sql,n));
  const replacementNames=['m138_create_oidc_attempt','m138_consume_oidc_attempt','m138_lookup_staff','m138_issue_staff_session','m138_resolve_staff_session','m138_revoke_staff_session'];
  check(replacementNames.every(n=>defines(fixture,n)&&!defines(sql,n)),'M138_REPLACEMENT_BOUNDARY');
  const missingSql=CANDIDATE_NAMES.filter(n=>!defines(sql+'\n'+fixture,n));
  check(missingMigrations.length===CANDIDATE_NAMES.length,'MIGRATION_BASELINE');
  check(JSON.stringify(missingSql)===JSON.stringify(['m117_lookup_active_staff_by_oidc_subject']),'MISSING_DIRECTORY');
  const store=read('server/api/_lib/staffSessionStore.js'),oidc=read('server/api/_lib/staffOidcPreviewRoutes.js');
  const revoke=read('tests/fixtures/m105-private-staff-scope-privileges.sql');
  const revokedSessionRpcs=CANDIDATE_NAMES.filter(n=>n.startsWith('m047_')).filter(n=>store.includes("'"+n+"'")&&new RegExp('revoke execute on function public\\.'+n+'\\s*\\(','i').test(revoke));
  check(revokedSessionRpcs.length===4&&oidc.includes('makeM138StaffSessionStore({rest})')&&oidc.includes("rpc/m138_lookup_staff")&&!oidc.includes('makeStaffSessionStore({rest})'),'AUTH_COMPATIBILITY');
  check(/grant select,insert,delete on public\.m045_oidc_attempts to service_role/i.test(read('tests/fixtures/m045-oidc-atomic-store.sql')),'ATTEMPT_PRIVILEGES');
  check(!/m\d{3}_test_|p_hold_ms|m049_synthetic_student_notes|m136_test_set_barrier/i.test(sql),'TEST_HELPER_IN_MIGRATIONS');
  check(p.rollback.mode==='deny_first'&&p.rollback.forbidden.includes('restore_m047_invoker_grants')&&p.rollback.forbidden.includes('copy_fixture_to_hosted'),'ROLLBACK');
  const counts=Object.fromEntries([...classes].map(k=>[k,p.inventory.filter(x=>x.classification===k).length]));
  return {milestone:'M-137',auditStatus:'PASS_REVIEW_ONLY',decision:'BLOCKED',stagingReady:false,productionReady:false,activateWriters:false,
    inventoryCounts:counts,missingMigrations,missingSql,revokedSessionRpcs,replacementNames,phases:p.phases.map(x=>x.id),
    findings:p.findings.map(({id,state,priority})=>({id,state,priority})),writerApprovals:0,writerTotal:10,archiveApprovals:0,archiveTotal:14};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  try{check(process.argv.slice(2).every(a=>['--json','--require-ready'].includes(a)),'ARGUMENT');
    console.log(JSON.stringify(reviewMigrationPlan(),null,2));
    if(process.argv.includes('--require-ready'))process.exitCode=2;
  }catch(e){console.error('M137_AUDIT_FAILED: '+(String(e.message).startsWith('M137_REVIEW_DRIFT_')?e.message:'SOURCE_REVIEW_UNAVAILABLE'));process.exitCode=1;}
}
