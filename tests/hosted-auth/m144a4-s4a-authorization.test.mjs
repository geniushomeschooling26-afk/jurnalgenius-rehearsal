import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {makeScopeDigest,validatePendingTemplate,validateAuthorization,validateOperation,validateRedactedEvidence,verifySource} from '../../scripts/m144a4-s4a-authorization-gate.mjs';
const load=p=>JSON.parse(readFileSync(new URL('../../'+p,import.meta.url),'utf8'));
const policy=load('tests/fixtures/m144a4-s4a-authorization-policy.json'),template=()=>load('tests/fixtures/m144a4-s4a-authorization-request.json');
const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const now=Date.parse('2026-11-14T04:10:00.000Z');
const roles=policy.approvalRoles,ops=policy.operations;
function bind(r){
 const digest=makeScopeDigest(r);
 roles.forEach((k,i)=>{r.approvals[k]={principalId:r.principals[k].principalId,decision:'APPROVE',scopeDigest:digest,signedAtUtc:'2026-11-14T03:59:00.000Z',signatureRef:id(10+i)};});
 r.revocationCheck={requestId:r.requestId,scopeDigest:digest,status:'NOT_REVOKED',checkedAtUtc:'2026-11-14T04:09:00.000Z',checkedByPrincipalId:r.principals.securityReviewer.principalId,recordRef:id(20)};
 return r;
}
function approval(){
 const r=template();
 Object.assign(r,{requestId:id(1),decision:'APPROVED',binding:{supabaseOrganizationId:'synthetic-org',vercelTeamId:'synthetic-team',vercelProjectId:'synthetic-project'},createdAtUtc:'2026-11-14T03:45:00.000Z',window:{startUtc:'2026-11-14T04:00:00.000Z',endUtc:'2026-11-14T05:00:00.000Z'},readOnlyCapabilityEvidenceRef:id(2),externalAuthorizationRecordRef:id(3)});
 r.principals={owner:{principalId:'synthetic-owner',displayName:'Synthetic Owner'},securityReviewer:{principalId:'synthetic-reviewer',displayName:'Synthetic Reviewer'},stagingOperator:{principalId:'synthetic-operator',displayName:'Synthetic Operator'}};
 return bind(r);
}
function op(r,i=0){const o=ops[i];return {requestId:r.requestId,scopeDigest:makeScopeDigest(r),runtimeCandidate:r.runtimeCandidate,evidenceClosure:r.evidenceClosure,projectRef:r.target.stagingRef,previewOrigin:r.target.previewOrigin,binding:structuredClone(r.binding),operationId:o.id,method:o.method,source:o.source,resource:o.resource,redirectPolicy:'none',credentials:'omit'};}
function evidence(r,i=0){const o=ops[i];return {schemaVersion:1,requestId:r.requestId,scopeDigest:makeScopeDigest(r),runtimeCandidate:r.runtimeCandidate,evidenceClosure:r.evidenceClosure,projectRef:r.target.stagingRef,previewOrigin:r.target.previewOrigin,operationId:o.id,gate:o.gate,observedAtUtc:'2026-11-14T04:05:00.000Z',reviewerPrincipalId:r.principals.securityReviewer.principalId,externalArtifactRef:id(100+i),status:'MATCH',facts:o.facts.map(id=>({id,status:'MATCH'})),publicKeyFingerprints:o.id==='public_jwks'?['a'.repeat(64)]:[]};}
const denied=fn=>assert.throws(fn,/M144A4_S4A_/);
test('source-only package and pending authorization are immutable and blocked',()=>{const p=validatePendingTemplate(template());assert.equal(p.hostedAccessAuthorized,false);denied(()=>validateAuthorization(template(),now));const r=verifySource();assert.equal(r.hostedChecksVerified,0);assert.equal(r.hostedChecksTotal,13);assert.equal(r.metadataGates,6);assert.equal(r.operations,11);assert.equal(r.protectedObjects,20);assert.equal(r.productionReady,false);assert.equal(r.activateWriters,false);assert.equal(r.hostedAccessAuthorized,false);});
test('synthetic valid shape never grants access; canonical digest stable across key order',()=>{const r=approval(),a=validateAuthorization(r,now);assert.equal(a.structureValid,true);assert.equal(a.hostedAccessAuthorized,false);assert.equal(a.requiresIndependentVerification,true);assert.equal(a.gatePromotionAllowed,false);assert.equal(makeScopeDigest(r),makeScopeDigest(Object.fromEntries(Object.entries(r).reverse())));});
test('all eleven synthetic operation/evidence shapes pass only in order and never authorize',()=>{const r=approval(),prior=[];for(let i=0;i<ops.length;i++){const a=validateOperation(r,op(r,i),now,prior);assert.equal(a.hostedAccessAuthorized,false);const v=evidence(r,i),b=validateRedactedEvidence(r,v,now);assert.equal(b.gatePromotionAllowed,false);assert.equal(b.stopRequired,false);prior.push(v);}});
test('window inclusive start and exclusive end',()=>{const r=approval();r.revocationCheck.checkedAtUtc=r.window.startUtc;assert.equal(validateAuthorization(r,Date.parse(r.window.startUtc)).structureValid,true);denied(()=>validateAuthorization(r,Date.parse(r.window.endUtc)));});
for(const [n,mut] of [
 ['production substitution',r=>r.target.stagingRef=r.target.productionExcludedRef],
 ['production exclusion removed',r=>r.target.productionExcludedRef=r.target.stagingRef],
 ['alternate provider',r=>r.target.providerOrigin='https://other.invalid'],
 ['alternate preview',r=>r.target.previewOrigin='https://other.invalid'],
 ['old runtime',r=>r.runtimeCandidate='0'.repeat(40)],
 ['old closure',r=>r.evidenceClosure='0'.repeat(40)],
 ['broadened scope',r=>r.scope='all_hosted'],
 ['gate 7 operation',r=>r.operations.push('provision_user')],
 ['omitted operation',r=>r.operations.pop()],
 ['missing named owner',r=>r.principals.owner=null],
 ['duplicate principal',r=>r.principals.stagingOperator.principalId=r.principals.owner.principalId],
 ['duplicate name',r=>r.principals.securityReviewer.displayName=r.principals.owner.displayName],
 ['unbound org',r=>r.binding.supabaseOrganizationId=null],
 ['unbound preview project',r=>r.binding.vercelProjectId=null],
 ['missing read capability',r=>r.readOnlyCapabilityEvidenceRef=null],
 ['missing external approval',r=>r.externalAuthorizationRecordRef=null],
 ['missing signature',r=>r.approvals.owner=null],
 ['same signature twice',r=>r.approvals.securityReviewer.signatureRef=r.approvals.owner.signatureRef],
 ['wrong approver',r=>r.approvals.owner.principalId='someone-else'],
 ['scope tampering',r=>r.binding.vercelTeamId='changed-team'],
 ['denied approval',r=>r.approvals.owner.decision='DENY'],
 ['late signature',r=>r.approvals.owner.signedAtUtc='2026-11-14T04:01:00.000Z'],
 ['old signature',r=>r.approvals.owner.signedAtUtc='2026-11-13T01:00:00.000Z'],
 ['window too long',r=>r.window.endUtc='2026-11-14T05:01:00.000Z'],
 ['non UTC window',r=>r.window.startUtc='2026-11-14T11:00:00+07:00'],
 ['invalid calendar',r=>r.window.startUtc='2026-11-31T04:00:00.000Z'],
 ['future window',r=>r.window.startUtc='2026-11-14T04:11:00.000Z'],
 ['revoked',r=>r.revocationCheck.status='REVOKED'],
 ['stale revocation',r=>r.revocationCheck.checkedAtUtc='2026-11-14T04:04:59.000Z'],
 ['future revocation',r=>r.revocationCheck.checkedAtUtc='2026-11-14T04:10:01.000Z'],
 ['wrong revocation reviewer',r=>r.revocationCheck.checkedByPrincipalId=r.principals.owner.principalId],
 ['missing revocation',r=>r.revocationCheck=null],
 ['raw secret field',r=>r.secretValue='synthetic-forbidden'],
 ['reused proof reference',r=>r.revocationCheck.recordRef=r.externalAuthorizationRecordRef]
])test('reject authorization: '+n,()=>{const r=approval();mut(r);denied(()=>validateAuthorization(r,now));});
for(const [n,mut] of [
 ['write method',v=>v.method='POST'],['unknown operation',v=>v.operationId='sql_select'],['production',v=>v.projectRef=policy.target.productionExcludedRef],['alternate origin',v=>v.previewOrigin='https://other.invalid'],['raw settings endpoint',v=>v.resource='https://other.invalid/settings'],['redirect follow',v=>v.redirectPolicy='follow'],['credentials include',v=>v.credentials='include'],['raw body',v=>v.body='forbidden'],['method override',v=>v.headers={'X-HTTP-Method-Override':'POST'}],['scope mismatch',v=>v.scopeDigest='0'.repeat(64)],['project binding mismatch',v=>v.binding.vercelProjectId='other-project']
])test('reject operation: '+n,()=>{const r=approval(),v=op(r);mut(v);denied(()=>validateOperation(r,v,now,[]));});
test('public GET exact endpoint; query, redirect, fragment, wrong host and path rejected',()=>{const r=approval(),i=ops.findIndex(x=>x.id==='oidc_discovery'),prior=ops.slice(0,i).map((_,j)=>evidence(r,j));for(const f of [v=>v.resource+='?x=1',v=>v.resource+='#fragment',v=>v.resource=v.resource.replace('supabase.co','other.invalid'),v=>v.resource+='/extra',v=>v.method='HEAD']){const v=op(r,i);f(v);denied(()=>validateOperation(r,v,now,prior));}});
test('no skipping, mismatched or unavailable prerequisite stops',()=>{const r=approval();denied(()=>validateOperation(r,op(r,1),now,[]));for(const status of ['MISMATCH','UNAVAILABLE']){const v=evidence(r);v.status=status;v.facts[0].status=status;assert.equal(validateRedactedEvidence(r,v,now).stopRequired,true);denied(()=>validateOperation(r,op(r,1),now,[v]));}});
for(const [n,mut] of [
 ['raw metadata',v=>v.rawResponse='forbidden'],['secret',v=>v.secret='forbidden'],['unreviewed fact',v=>v.facts[0].id='secret_value'],['wrong reviewer',v=>v.reviewerPrincipalId='other-reviewer'],['wrong gate',v=>v.gate=7],['future observation',v=>v.observedAtUtc='2026-11-14T04:11:00.000Z'],['old observation',v=>v.observedAtUtc='2026-11-14T03:59:00.000Z'],['wrong artifact ref',v=>v.externalArtifactRef='https://other.invalid/raw'],['forged match',v=>v.facts[0].status='MISMATCH'],['unexpected fingerprint',v=>v.publicKeyFingerprints=['a'.repeat(64)]],['production evidence',v=>v.projectRef=policy.target.productionExcludedRef]
])test('reject evidence: '+n,()=>{const r=approval(),v=evidence(r);mut(v);denied(()=>validateRedactedEvidence(r,v,now));});
test('JWKS requires distinct public SHA256 fingerprints only; no raw key',()=>{const r=approval(),i=ops.findIndex(x=>x.id==='public_jwks');for(const f of [v=>v.publicKeyFingerprints=[],v=>v.publicKeyFingerprints=['a'.repeat(64),'a'.repeat(64)],v=>v.publicKeyFingerprints=['not-a-fingerprint'],v=>v.privateKey='forbidden']){const v=evidence(r,i);f(v);denied(()=>validateRedactedEvidence(r,v,now));}});
