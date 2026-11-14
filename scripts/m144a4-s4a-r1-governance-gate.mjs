// M-144A4-S4A-R1: single owner/operator, independent external review. No hosted transport or execution.
import {readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {isDeepStrictEqual as eq} from 'node:util';
import {reviewM144A} from './m144a-staging-preflight.mjs';
const ROOT=fileURLToPath(new URL('../',import.meta.url));
const BASE='7377acd9d666d401aad1fdec96f7fe2b6ee7433a',RUNTIME='f47ec589dcbd85106fc1ee706098890271e1cc00',GOV='58d63245d30b8e13f747420a1f8c7437f80c18bf',TREE='7f78c2e6768bfee80d896b4a63b0c10ffb86424d';
const P='tests/fixtures/m144a4-s4a-r1-governance-policy.json',A='tests/fixtures/m144a4-s4a-r1-authorization-request.json',FILES=[".github/workflows/m144a4-s4a-r1-governance.yml","docs/counselor-reports/m144a4-s4a-r1-single-owner-governance.md","scripts/m144a4-s4a-r1-governance-gate.mjs","tests/fixtures/m144a4-s4a-r1-authorization-request.json","tests/fixtures/m144a4-s4a-r1-governance-policy.json","tests/hosted-auth/m144a4-s4a-r1-governance.test.mjs"],PINS={"tests/fixtures/m144a4-s4a-r1-governance-policy.json":"83132cdb31487da0be51de60c7e3b95bc960372e","tests/fixtures/m144a4-s4a-r1-authorization-request.json":"44a7dc59c5cfd31c09e0a64a3ef50002a297a8c9","docs/counselor-reports/m144a4-s4a-r1-single-owner-governance.md":"fefbd4768cfc04a68450e391bb7e8bdf609e59e5"};
const check=(ok,c)=>{if(!ok)throw Error('M144A4_S4A_R1_'+c);};
const read=(root,p)=>readFileSync(join(root,p),'utf8');
const git=(root,...a)=>execFileSync('git',['-C',root,...a],{encoding:'utf8',stdio:['ignore','pipe','ignore']}).trim();
const keys=(o,ks)=>o!==null&&typeof o==='object'&&!Array.isArray(o)&&eq(Object.keys(o).sort(),ks.slice().sort());
const uuid=v=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(v);
const ident=v=>typeof v==='string'&&/^[A-Za-z0-9][A-Za-z0-9_.:-]{2,127}$/.test(v);
const sha=v=>typeof v==='string'&&/^[0-9a-f]{64}$/.test(v);
const name=v=>typeof v==='string'&&v.length>=3&&v.length<=100&&v===v.trim()&&/^[\p{L}\p{M}][\p{L}\p{M} .'-]+$/u.test(v);
function utc(v){if(typeof v!=='string'||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(v))return NaN;const t=Date.parse(v);return Number.isFinite(t)&&new Date(t).toISOString()===v?t:NaN;}
function blob(s){const b=Buffer.from(s);return createHash('sha1').update('blob '+b.length+'\0').update(b).digest('hex');}
function pinned(root,path){const raw=read(root,path);check(blob(raw)===PINS[path],'PIN');return JSON.parse(raw);}
const policy=pinned(ROOT,P),pending=pinned(ROOT,A),ROLES=policy.approvalRoles,OPS=policy.operations;
const REQUEST_KEYS=Object.keys(pending),BIND=policy.requiredBindingFields,ATTEST=policy.requiredAttestations,PROOFS=policy.requiredProofRefs;
const release=()=>({hostedAccessAuthorized:false,gatePromotionAllowed:false,requiresIndependentVerification:true});
function canonical(v){
 if(Array.isArray(v))return v.map(canonical);
 if(v!==null&&typeof v==='object')return Object.fromEntries(Object.keys(v).sort().map(k=>[k,canonical(v[k])]));
 return v;
}
// The digest binds all approved scope and principals. It is NOT a signature.
export function makeScopeDigest(r){
 const {requestId,scope,runtimeCandidate,evidenceClosure,governanceBaseline,target,binding,createdAtUtc,window,operations,principals,attestations}=r; const proofRefs=Object.fromEntries(PROOFS.map(k=>[k,r[k]]));
 return createHash('sha256').update(JSON.stringify(canonical({schemaVersion:r.schemaVersion,requestId,scope,runtimeCandidate,evidenceClosure,governanceBaseline,target,binding,createdAtUtc,window,operations,principals,attestations,proofRefs}))).digest('hex');
}
export function validatePendingTemplate(r){
 check(eq(r,pending),'PENDING_TEMPLATE');
 check(r.decision==='PENDING'&&r.requestId===null&&r.createdAtUtc===null&&r.window.startUtc===null&&r.window.endUtc===null&&r.revocationCheck===null&&PROOFS.every(k=>r[k]===null)&&ATTEST.every(k=>r.attestations[k]===null)&&Object.values(r.binding).every(v=>v===null)&&ROLES.every(k=>r.principals[k]===null&&r.approvals[k]===null),'PENDING_STATE');
 return {decision:'PENDING_EXPLICIT_AUTHORIZATION',...release()};
}
// Structural review only. Even a valid hypothetical record NEVER authorizes hosted access.
// Trusted signatures, actual role authority, revocation source and read capability must be independently verified in a separately approved S4B.
export function validateAuthorization(r,nowMs){
 check(Number.isSafeInteger(nowMs)&&nowMs>=0&&nowMs<=8640000000000000,'CLOCK');
 check(keys(r,REQUEST_KEYS)&&r.schemaVersion===2&&r.decision==='APPROVED'&&uuid(r.requestId),'REQUEST');
 check(r.scope===pending.scope&&r.runtimeCandidate===RUNTIME&&r.evidenceClosure===BASE&&r.governanceBaseline===GOV&&eq(r.target,policy.target)&&eq(r.operations,OPS.map(o=>o.id)),'SCOPE');
 check(keys(r.binding,BIND)&&BIND.every(k=>ident(r.binding[k]))&&new Set(Object.values(r.binding)).size===3,'BINDING');
 check(keys(r.attestations,ATTEST)&&ATTEST.every(k=>r.attestations[k]===true),'ATTESTATIONS');
 check(PROOFS.every(k=>uuid(r[k]))&&new Set(PROOFS.map(k=>r[k])).size===PROOFS.length,'EXTERNAL_PROOF');
 check(keys(r.window,['startUtc','endUtc']),'WINDOW');
 const created=utc(r.createdAtUtc),start=utc(r.window.startUtc),end=utc(r.window.endUtc);
 check(Number.isFinite(created)&&Number.isFinite(start)&&Number.isFinite(end)&&created<=start&&start-created<=policy.maxApprovalAgeHours*3600000&&end>start&&end-start<=policy.maxWindowMinutes*60000&&nowMs>=start&&nowMs<end,'WINDOW');
 check(keys(r.principals,ROLES)&&keys(r.approvals,ROLES),'ROLES');
 for(const role of ROLES){
  const v=r.principals[role];
  check(keys(v,['principalId','displayName'])&&ident(v.principalId)&&name(v.displayName),'PRINCIPAL');
 }
 check(new Set(ROLES.map(k=>r.principals[k].principalId.toLowerCase())).size===ROLES.length&&new Set(ROLES.map(k=>r.principals[k].displayName.normalize('NFKC').toLowerCase())).size===ROLES.length,'INDEPENDENCE');
 const digest=makeScopeDigest(r),refs=PROOFS.map(k=>r[k]),signed=[];
 for(const role of ROLES){
  const a=r.approvals[role];
  check(keys(a,['principalId','decision','scopeDigest','signedAtUtc','signatureRef'])&&a.principalId===r.principals[role].principalId&&a.decision==='APPROVE'&&a.scopeDigest===digest&&uuid(a.signatureRef),'APPROVAL');
  const at=utc(a.signedAtUtc);check(Number.isFinite(at)&&at>=created&&at<=start&&at<=nowMs&&start-at<=policy.maxApprovalAgeHours*3600000,'APPROVAL_TIME');signed.push(at);refs.push(a.signatureRef);
 }
 const rev=r.revocationCheck;
 check(keys(rev,['requestId','scopeDigest','status','checkedAtUtc','checkedByPrincipalId','recordRef'])&&rev.requestId===r.requestId&&rev.scopeDigest===digest&&rev.status==='NOT_REVOKED'&&rev.checkedByPrincipalId===r.principals.externalReviewer.principalId&&uuid(rev.recordRef),'REVOCATION');
 const checked=utc(rev.checkedAtUtc);
 check(Number.isFinite(checked)&&checked>=Math.max(...signed)&&checked<=nowMs&&nowMs-checked<=policy.maxRevocationCheckAgeSeconds*1000,'REVOCATION_TIME');
 refs.push(rev.recordRef);check(new Set(refs).size===refs.length,'PROOF_REUSE');
 return {structureValid:true,scopeDigest:digest,decision:'REVIEW_REQUIRED_NO_ACCESS',...release()};
}
const OP_KEYS=['requestId','scopeDigest','runtimeCandidate','evidenceClosure','projectRef','previewOrigin','binding','operationId','method','source','resource','redirectPolicy','credentials'];
const EVIDENCE_KEYS=['schemaVersion','requestId','scopeDigest','runtimeCandidate','evidenceClosure','projectRef','previewOrigin','operationId','gate','observedAtUtc','reviewerPrincipalId','externalArtifactRef','status','facts','publicKeyFingerprints'];
const statuses=policy.redactedEvidence.allowedStatuses;
function findOp(id){const o=OPS.find(v=>v.id===id);check(Boolean(o),'OPERATION');return o;}
export function validateRedactedEvidence(r,v,nowMs){
 const auth=validateAuthorization(r,nowMs);
 check(keys(v,EVIDENCE_KEYS)&&v.schemaVersion===1&&v.requestId===r.requestId&&v.scopeDigest===auth.scopeDigest&&v.runtimeCandidate===RUNTIME&&v.evidenceClosure===BASE&&v.projectRef===policy.target.stagingRef&&v.previewOrigin===policy.target.previewOrigin,'EVIDENCE_SCOPE');
 const op=findOp(v.operationId),at=utc(v.observedAtUtc);
 check(v.gate===op.gate&&Number.isFinite(at)&&at>=utc(r.window.startUtc)&&at<=nowMs&&at<utc(r.window.endUtc)&&v.reviewerPrincipalId===r.principals.externalReviewer.principalId&&uuid(v.externalArtifactRef),'EVIDENCE_REVIEW');
 check(statuses.includes(v.status)&&Array.isArray(v.facts)&&v.facts.length===op.facts.length&&v.facts.every((f,i)=>keys(f,['id','status'])&&f.id===op.facts[i]&&statuses.includes(f.status)),'EVIDENCE_FACTS');
 const expected=v.facts.some(f=>f.status==='MISMATCH')?'MISMATCH':v.facts.some(f=>f.status==='UNAVAILABLE')?'UNAVAILABLE':'MATCH';
 check(v.status===expected,'EVIDENCE_STATUS');
 const fp=v.publicKeyFingerprints;
 check(Array.isArray(fp)&&fp.length<=20&&fp.every(sha)&&new Set(fp).size===fp.length&&(op.id==='public_jwks'?(v.status!=='MATCH'||fp.length>0):fp.length===0),'FINGERPRINTS');
 return {structureValid:true,stopRequired:v.status!=='MATCH',...release()};
}
export function validateOperation(r,v,nowMs,prior=[]){
 const auth=validateAuthorization(r,nowMs);
 check(keys(v,OP_KEYS)&&v.requestId===r.requestId&&v.scopeDigest===auth.scopeDigest&&v.runtimeCandidate===RUNTIME&&v.evidenceClosure===BASE&&v.projectRef===policy.target.stagingRef&&v.previewOrigin===policy.target.previewOrigin&&eq(v.binding,r.binding),'OP_SCOPE');
 const op=findOp(v.operationId);
 check(v.method===op.method&&v.source===op.source&&v.resource===op.resource&&v.redirectPolicy==='none'&&v.credentials==='omit','OP_BOUNDARY');
 const index=OPS.indexOf(op);
 check(Array.isArray(prior)&&prior.length===index,'OP_ORDER');
 let last=utc(r.window.startUtc);const refs=new Set();
 for(let i=0;i<prior.length;i++){
  const p=prior[i],result=validateRedactedEvidence(r,p,nowMs),at=utc(p.observedAtUtc);
  check(p.operationId===OPS[i].id&&p.status==='MATCH'&&!result.stopRequired&&at>=last&&!refs.has(p.externalArtifactRef),'OP_PREREQUISITE');
  refs.add(p.externalArtifactRef);last=at;
 }
 return {structureValid:true,decision:'REVIEW_REQUIRED_NO_ACCESS',gate:op.gate,operationId:op.id,...release()};
}
export function verifySource(root=ROOT){
 const p=pinned(root,P),r=pinned(root,A);
 check(eq(p,policy)&&eq(r,pending),'PINNED_PACKAGE');
 validatePendingTemplate(r);
 check(p.runtimeCandidate===RUNTIME&&p.evidenceClosure===BASE&&p.governanceBaseline===GOV&&p.governanceBaselineTree===TREE&&p.governance.actualAuthorityVerified===false&&p.governance.actualReadCapabilityVerified===false&&p.governance.actualExternalReviewVerified===false&&p.governance.transportImplemented===false&&p.governance.accessAuthorized===false&&p.hostedChecksVerified===0&&p.hostedChecksTotal===13&&p.hostedAccessAuthorized===false&&p.readOnly.networkEnabled===false&&p.readOnly.actualReadCapabilityVerified===false&&p.allowedGates.length===6&&p.allowedGates.every((g,i)=>g.number===i+1&&g.verified===false&&g.evidence===null)&&p.excludedGates.length===7&&Object.values(p.flags).every(x=>x===false),'PACKAGE_HOLD');
 check(git(root,'rev-parse',GOV+'^{tree}')===TREE,'BASE_TREE');
 check(eq(git(root,'diff','--no-renames','--name-only',GOV,'HEAD').split('\n').filter(Boolean).sort(),FILES),'DELTA');
 for(const f of FILES)check(git(root,'diff','--no-renames','--name-status',GOV,'HEAD','--',f)==='A\t'+f,'ADDITIONS_ONLY');
 for(const [f,id] of Object.entries(PINS))check(git(root,'rev-parse','HEAD:'+f)===id&&blob(read(root,f))===id,'PIN');
 for(const [f,id] of Object.entries(p.protectedObjects))check(git(root,'rev-parse',GOV+':'+f)===id&&git(root,'rev-parse','HEAD:'+f)===id,'PROTECTED_OBJECT');
 check(git(root,'status','--porcelain')==='','CLEAN_TREE');
 const prior=reviewM144A(root);
 check(prior.decision==='BLOCKED'&&prior.hostedGates===0&&prior.productionReady===false&&prior.activateWriters===false&&prior.stagingReady===false&&prior.approvedHostedDeployment===false,'PRIOR_GATE');
 return {milestone:p.milestone,auditStatus:'PASS_SOURCE_ONLY_SINGLE_OWNER_GOVERNANCE',decision:'PENDING_EXPLICIT_AUTHORIZATION',sourceCandidate:git(root,'rev-parse','HEAD'),runtimeCandidate:RUNTIME,evidenceClosure:BASE,protectedObjects:Object.keys(p.protectedObjects).length,governanceBaseline:GOV,approvalRoles:ROLES.length,externalReviewRequired:true,metadataGates:6,operations:OPS.length,hostedChecksVerified:0,hostedChecksTotal:13,...p.flags,...release()};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 try{const a=process.argv.slice(2);check(a.length===0||a.length===1&&a[0]==='--require-authorized','ARGS');console.log(JSON.stringify(verifySource(),null,2));if(a.length)process.exitCode=2;}
 catch(e){console.error(String(e.message).startsWith('M144A4_S4A_R1_')?e.message:'M144A4_S4A_R1_SOURCE_UNAVAILABLE');process.exitCode=1;}
}
