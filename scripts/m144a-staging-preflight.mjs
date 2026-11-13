// M-144A source-only preflight. Never connects to DB, network or deployment.
import {readFileSync,readdirSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {join} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
const ROOT=fileURLToPath(new URL('../',import.meta.url));
const FLAGS=['stagingReady','productionReady','activateWriters','approvedHostedDeployment'];
const STAGE='jbalmcdlclnipljkurpe',PROD='qsrkbfxhlhmwsekwcxkx';
const sha='2b0f39dee6a8dbcdc6888b2077161fafcdae10bf',tree='35bee101e82dbb17129db925966d658322b772ac';
const eq=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const check=(ok,code)=>{if(!ok)throw Error('M144A_DRIFT_'+code);};
const safeKeys=(o,keys)=>o!==null&&typeof o==='object'&&!Array.isArray(o)&&eq(Object.keys(o).sort(),keys.slice().sort());
function blob(bytes){const b=Buffer.from(bytes);return createHash('sha1').update('blob '+b.length+'\0').update(b).digest('hex');}
export function reviewM144A(root=ROOT,{readFile=readFileSync,listDir=readdirSync}={}){
 const read=p=>readFile(join(root,p));
 const str=p=>Buffer.from(read(p)).toString('utf8');
 const json=p=>JSON.parse(str(p));
 const p=json('db/rehearsal/m144/preflight.json'),m=json('db/rehearsal/m143/manifest.json'),h=json('db/rehearsal/m143/operational-handoff.json');
 const w=json('tests/fixtures/m095-source-writer-cutover-gates.json'),a=json('tests/fixtures/m090-archive-security-release-gates.json');
 check(p.milestone==='M-144A'&&p.status==='source_preflight_only_blocked'&&m.milestone==='M-143E3C4D'&&h.milestone==='M-143E3C4D','STATE');
 check([p,m,h].every(o=>FLAGS.every(k=>o[k]===false)),'FLAGS');
 check(p.candidate.commit===sha&&p.candidate.tree===tree&&p.candidate.run===43372921124&&p.candidate.jobsPassed===4&&p.candidate.offlinePassed===421,'BASELINE_EVIDENCE');
 check(m.status==='candidate_only_blocked'&&h.status==='candidate_only_blocked'&&h.candidatePacks===13&&Array.isArray(h.rawAuditSelectExceptions)&&h.rawAuditSelectExceptions.length===0,'M143_STATUS');
 check(safeKeys(m.approvals,['owner','securityReviewer','stagingOperator','productionOperator'])&&Object.values(m.approvals).every(x=>x===null),'M143_APPROVALS');
 check(safeKeys(p.approvalScope,['requested','owner','securityReviewer','stagingOperator','productionOperator','authorizedWindow','evidence'])&&p.approvalScope.requested==='metadata_only_staging_preflight'&&Object.entries(p.approvalScope).every(([k,v])=>k==='requested'||v===null),'AUTHORIZATION');
 check(w.productionReady===false&&w.activateWriters===false&&w.surfaceGates.length===10&&w.surfaceGates.every(g=>g.productionApproved===false)&&a.productionReady===false&&Object.keys(a.releaseGates).length===14&&Object.values(a.releaseGates).every(x=>x===false),'LIVE_GATES');
 const target=p.target;
 check(target.stagingRef===STAGE&&target.productionRef===PROD&&target.stagingRef!==target.productionRef&&target.historicalOnly===true,'TARGET');
 check(['verifiedProjectIdentity','verifiedSyntheticOnly','verifiedIsolation','verifiedMigrationHistory','verifiedPreviewBinding'].every(k=>target[k]===false)&&target.previewOrigin===null,'TARGET_PROOF');
 check(eq(target.historicalEvidence,['docs/counselor-reports/m013-new-supabase-staging-target.md','docs/counselor-reports/m014-staging-installed.md','docs/counselor-reports/m015-staging-security-and-fixtures.md'])&&target.historicalEvidence.every(f=>str(f).includes(STAGE)),'HISTORY');
 check(str(target.historicalEvidence[1]).includes('versi tidak sama')&&str(target.historicalEvidence[2]).includes('synthetic fixture data'),'HISTORY_MAPPING');
 check(p.candidate.pack.length===13&&eq(p.candidate.pack,m.pack)&&p.candidate.baseline.length===14,'PACK_COUNT');
 for(const [kind,entries,dir] of [['BASE',p.candidate.baseline,'supabase/migrations'],['PACK',p.candidate.pack,'db/rehearsal/m143']]){
  const files=listDir(join(root,dir)).filter(x=>x.endsWith('.sql')).sort().map(x=>dir+'/'+x);
  check(eq(entries.map(x=>x.path).sort(),files)&&new Set(entries.map(x=>x.path)).size===entries.length,kind+'_FILES');
  for(const e of entries){check(safeKeys(e,['path','gitBlob'])&&e.path.startsWith(dir+'/')&&/^[a-f0-9]{40}$/.test(e.gitBlob)&&blob(read(e.path))===e.gitBlob,kind+'_HASH');}
 }
 check(p.candidate.pack.every((e,i)=>e.path.startsWith('db/rehearsal/m143/'+String(i+1).padStart(3,'0')+'-')),'PACK_ORDER');
 const ids=h.hostedGates.map(x=>x.id),mapped=p.phases.flatMap(x=>x.gates);
 check(ids.length===15&&new Set(ids).size===15&&eq(mapped,ids)&&eq(p.phases.map(x=>x.id),['M-144A','M-144B','M-144C','M-144D','M-144E','M-145'])&&p.phases.every(x=>x.mayDeploy===false)&&h.hostedGates.every(x=>x.passed===false&&x.evidence===null),'HOSTED_GATES');
 check(eq(p.checks.map(x=>x.id),['target_project_identity_and_organization','staging_not_production_or_replica','synthetic_only_inventory_attestation','baseline_history_and_schema_checksum_mapping','effective_role_acl_default_privileges_and_exposed_schemas','preview_ingress_and_old_deployment_isolation','server_only_secret_binding_and_oidc_registration','approved_read_only_scope_and_window'])&&p.checks.every(x=>x.verified===false&&x.evidence===null),'PREFLIGHT_GATES');
 const guards=['staffOidcPreviewRoutes.js','cleanReportsM143.js','teacherAdminM143.js','teacherJournalM143.js','operatorHealthM143.js'];
 for(const f of guards){
  const s=str('server/api/_lib/'+f);
  check(s.includes('https://'+STAGE+'.supabase.co')&&!s.includes('https://'+PROD+'.supabase.co')&&/VERCEL_ENV\s*!==\s*'preview'/.test(s),'PREVIEW_GUARD');
 }
 const vercel=json('vercel.json'),router=str('server/api/router.js'),closure=str('server/api/_lib/legacyClosureM143.js');
 check(vercel.rewrites.some(x=>x.source==='/api/:route*'&&x.destination==='/api/index?route=:route*')&&router.includes("'admin/operator-health'")&&router.includes("'admin/staff-oidc/callback'")&&closure.includes('JG_STAFF_DB_CONTRACT'),'INGRESS');
 return {milestone:'M-144A',auditStatus:'PASS_SOURCE_PREFLIGHT_ONLY',decision:'BLOCKED',candidateCommit:sha,verifiedDisposableRun:p.candidate.run,baselineFiles:14,rehearsalPacks:13,stagingRef:STAGE,productionExcludedRef:PROD,hostedChecks:0,hostedChecksTotal:8,hostedGates:0,hostedGatesTotal:15,writerApprovals:0,archiveApprovals:0,...Object.fromEntries(FLAGS.map(k=>[k,false])),next:'explicit_metadata_only_staging_authorization'};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 try{
  check(process.argv.slice(2).every(x=>x==='--require-ready'),'ARGUMENT');
  console.log(JSON.stringify(reviewM144A(),null,2));
  if(process.argv.includes('--require-ready'))process.exitCode=2;
 }catch(e){console.error('M144A_PREFLIGHT_FAILED: '+(String(e.message).startsWith('M144A_DRIFT_')?e.message:'SOURCE_REVIEW_UNAVAILABLE'));process.exitCode=1;}
}
