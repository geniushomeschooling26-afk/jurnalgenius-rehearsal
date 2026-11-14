// Source-only immutable evidence closure. No hosted transport or deployment.
import {readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {isDeepStrictEqual as eq} from 'node:util';
import {authOnlyReady,exactStaffOidcTarget,HOSTED_PROVIDER,HOSTED_APP,AUTH_ONLY_LANDING} from '../server/api/_lib/staffOidcAuthOnlyM144A4.js';
import {academicConsentConfig,CALLBACK_PATH} from '../src/features/admin/auth/supabaseAcademicConsent.js';
import {reviewM144A} from './m144a-staging-preflight.mjs';
const ROOT=fileURLToPath(new URL('../',import.meta.url));
const BASE='f47ec589dcbd85106fc1ee706098890271e1cc00',S1='f236e0f0e9dd4ba0dfcbf05aefae58c27a99cba7',A3='f3b157eab99a2df1807330da841e5382ce89ba85',TREE='c9394da3010a8acd72daceeccef06f92052b673c';
const E='tests/fixtures/m144a4-s3-final-evidence.json',P='tests/fixtures/m144a4-s3-hosted-acceptance.json',FILES=[".github/workflows/m144a4-s3-evidence-closure.yml","docs/counselor-reports/m144a4-s3-hosted-acceptance.md","scripts/m144a4-s3-evidence-closure.mjs","tests/fixtures/m144a4-s3-final-evidence.json","tests/fixtures/m144a4-s3-hosted-acceptance.json","tests/hosted-auth/m144a4-s3-evidence.test.mjs"],PINS={"tests/fixtures/m144a4-s3-final-evidence.json":"fabc44b5f2b5df605604406c856d52e8b29d2b04","tests/fixtures/m144a4-s3-hosted-acceptance.json":"1d94ca8a86764915e9a1a4a251baedaa98123ee5","docs/counselor-reports/m144a4-s3-hosted-acceptance.md":"e721d1a5335a7b842d7ec3589f80d53554ac9857"};
const HISTORICAL_WORKFLOW=".github/workflows/m144a4-s2-auth-only.yml",HISTORICAL_WORKFLOW_BLOB="ae4f85af0fd6d0fcdbf1f773c1ddea2a605a22f3";
const check=(ok,c)=>{if(!ok)throw Error('M144A4_S3_'+c);};
const read=(root,p)=>readFileSync(join(root,p),'utf8');
const git=(root,...a)=>execFileSync('git',['-C',root,...a],{encoding:'utf8',stdio:['ignore','pipe','ignore']}).trim();
function blob(s){const b=Buffer.from(s);return createHash('sha1').update('blob '+b.length+'\0').update(b).digest('hex');}
const pin=(v,path)=>check(blob(JSON.stringify(v,null,2)+'\n')===PINS[path],'MANIFEST_PIN');
export function validateEvidence(e){
 check(e?.testedCommit===BASE&&e.testedTree===TREE&&e.decision==='S2_FINAL_PASS_REHEARSAL_ONLY','BASELINE');
 check(e.runs?.length===4&&e.runs.every(r=>r.sha===BASE&&r.attempt===1&&r.status==='completed'&&r.conclusion==='success'&&r.jobs.every(j=>j.conclusion==='success'))&&e.runs.flatMap(r=>r.jobs).length===9&&new Set(e.runs.flatMap(r=>r.jobs.map(j=>j.id))).size===9,'RUNS');
 check(e.counts?.sourceTests===85&&e.counts.offlineTests===439&&e.counts.sdkTests===9,'COUNTS');
 check(e.flags&&Object.values(e.flags).every(v=>v===false),'FLAGS');pin(e,E);return true;
}
export function validatePlan(p){
 check(p?.candidate===BASE&&p.decision==='BLOCKED'&&p.scope==='source_only_unapplied'&&p.configuration?.applied===false,'SCOPE');
 check(p.authorization&&Object.values(p.authorization).every(v=>v===null),'AUTHORIZATION');
 check(p.hostedChecks?.length===13&&p.hostedChecks.every(g=>g.verified===false&&g.evidence===null)&&p.negativeChecks?.length===26&&p.negativeChecks.every(g=>g.hostedVerified===false&&g.evidence===null),'HOSTED_GATES');
 check(p.flags&&Object.values(p.flags).every(v=>v===false)&&p.rollback?.authorized===false,'RELEASE');
 const c=p.configuration;
 check(c.serverExact.SUPABASE_URL===HOSTED_PROVIDER&&c.serverExact.JG_STAFF_OIDC_APP_ORIGIN===HOSTED_APP&&p.oauth.landingPath===AUTH_ONLY_LANDING&&eq(p.oauth.redirectUris,[HOSTED_APP+CALLBACK_PATH]),'TARGET');
 const v={...c.serverExact,...c.browserExact,JG_STAFF_OIDC_CLIENT_ID:'synthetic-s3-client',VITE_JG_ACADEMIC_AUTH_CLIENT_ID:'synthetic-s3-client',VITE_JG_ACADEMIC_AUTH_PUBLISHABLE_KEY:'sb_publishable_'+'S'.repeat(24)};
 check(authOnlyReady(v)&&exactStaffOidcTarget(v)&&academicConsentConfig(v,HOSTED_APP)?.authOnly===true,'AUTH_ONLY_CONFIG');
 for(const k of c.mustRemainUnset)check(!authOnlyReady({...v,[k]:'preview'}),'WRITER_CONFLICT');
 check(!exactStaffOidcTarget({...v,JG_STAFF_OIDC_ISSUER:'https://foreign.invalid/auth/v1'}),'FOREIGN_TARGET');
 check(!authOnlyReady({...v,VITE_JG_ACADEMIC_AUTH_CLIENT_ID:'wrong-client'}),'CLIENT_ALIGNMENT');
 pin(p,P);return true;
}
export function verifySource(root=ROOT){
 const e=JSON.parse(read(root,E)),p=JSON.parse(read(root,P));validateEvidence(e);validatePlan(p);
 check(git(root,'rev-parse',BASE+'^{tree}')===TREE,'TESTED_TREE');
 const paths=git(root,'diff','--no-renames','--name-only',BASE,'HEAD').split('\n').filter(Boolean).sort();
 check(eq(paths,[...FILES,HISTORICAL_WORKFLOW].sort()),'S3_DELTA');
 check(git(root,'diff','--no-renames','--name-status',BASE,'HEAD','--',HISTORICAL_WORKFLOW)==='M\t'+HISTORICAL_WORKFLOW&&git(root,'rev-parse','HEAD:'+HISTORICAL_WORKFLOW)===HISTORICAL_WORKFLOW_BLOB&&blob(read(root,HISTORICAL_WORKFLOW))===HISTORICAL_WORKFLOW_BLOB,'HISTORICAL_WORKFLOW');
 for(const path of FILES)check(git(root,'diff','--no-renames','--name-status',BASE,'HEAD','--',path)==='A\t'+path,'S3_ADDITIONS_ONLY');
 for(const [path,id] of Object.entries(PINS))check(git(root,'rev-parse','HEAD:'+path)===id&&blob(read(root,path))===id,'S3_BLOB');
 check(git(root,'status','--porcelain')==='','CLEAN_TREE');
 for(const [path,id] of Object.entries(e.s1ProtectedObjects))check(git(root,'rev-parse',A3+':'+path)===id&&git(root,'rev-parse',S1+':'+path)===id,'S1_OBJECT');
 const delta=git(root,'diff','--no-renames','--name-only',S1,BASE).split('\n').filter(Boolean).sort();
 check(eq(delta,[...Object.keys(e.s2ReviewedBlobs),'scripts/m144a4-s2-successor.mjs'].sort()),'S2_DELTA');
 for(const [path,id] of Object.entries({...e.s2ReviewedBlobs,'scripts/m144a4-s2-successor.mjs':e.s2SuccessorBlob}))check(git(root,'rev-parse',BASE+':'+path)===id&&git(root,'rev-parse','HEAD:'+path)===(path===HISTORICAL_WORKFLOW?HISTORICAL_WORKFLOW_BLOB:id),'S2_BLOB');
 for(const [path,id] of Object.entries(e.s2ImmutableObjects))check(git(root,'rev-parse',S1+':'+path)===id&&git(root,'rev-parse',BASE+':'+path)===id&&git(root,'rev-parse','HEAD:'+path)===id,'IMMUTABLE');
 const prior=reviewM144A(root);check(prior.decision==='BLOCKED'&&prior.hostedGates===0&&prior.productionReady===false&&prior.activateWriters===false&&prior.stagingReady===false&&prior.approvedHostedDeployment===false,'PRIOR_GATE');
 return {milestone:'M-144A4-S3',auditStatus:'PASS_SOURCE_ONLY_EVIDENCE',decision:'BLOCKED',testedCommit:BASE,sourceCandidate:git(root,'rev-parse','HEAD'),workflows:4,jobs:9,s1ProtectedObjects:21,s2ReviewedBlobs:35,s2ChangedFiles:36,s2ImmutableObjects:12,historicalWorkflowRoutingChanges:1,hostedChecksVerified:0,hostedChecksTotal:13,...p.flags};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 try{const a=process.argv.slice(2);check(a.length===0||a.length===1&&a[0]==='--require-ready','ARGS');console.log(JSON.stringify(verifySource(),null,2));if(a.length)process.exitCode=2;}
 catch(e){console.error(String(e.message).startsWith('M144A4_S3_')?e.message:'M144A4_S3_SOURCE_UNAVAILABLE');process.exitCode=1;}
}
