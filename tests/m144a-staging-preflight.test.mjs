import test from 'node:test';import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';import {spawnSync} from 'node:child_process';import {fileURLToPath} from 'node:url';
import {reviewM144A} from '../scripts/m144a-staging-preflight.mjs';
const root=fileURLToPath(new URL('../',import.meta.url));
const path='db/rehearsal/m144/preflight.json';
function mutate(file,fn){return {readFile:p=>{const b=readFileSync(p);return p.endsWith(file)?Buffer.from(fn(b.toString('utf8'))):b;}};}
const jsonChange=fn=>mutate(path,s=>{const p=JSON.parse(s);fn(p);return JSON.stringify(p);});
test('M144A exact 14 baseline and 13 reviewed pack bytes, source-only BLOCKED result',()=>{
 const p=reviewM144A(root);assert.equal(p.auditStatus,'PASS_SOURCE_PREFLIGHT_ONLY');assert.equal(p.decision,'BLOCKED');assert.equal(p.baselineFiles,14);assert.equal(p.rehearsalPacks,13);assert.equal(p.hostedChecks,0);assert.equal(p.hostedGates,0);assert.equal(p.writerApprovals,0);assert.equal(p.archiveApprovals,0);assert.equal(p.approvedHostedDeployment,false);
});
test('M144A rejects wrong project, unverified target and invented approval',()=>{
 for(const [fn,code] of [[p=>p.target.stagingRef=p.target.productionRef,'TARGET'],[p=>p.target.verifiedIsolation=true,'TARGET_PROOF'],[p=>p.approvalScope.owner='unverified','AUTHORIZATION'],[p=>p.approvedHostedDeployment=true,'FLAGS']])assert.throws(()=>reviewM144A(root,jsonChange(fn)),new RegExp('M144A_DRIFT_'+code));
});
test('M144A rejects baseline and rehearsal byte drift independently of manifest claims',()=>{
 assert.throws(()=>reviewM144A(root,mutate('supabase/migrations/20260810000100_core_schema.sql',s=>s+'\n-- changed')),/M144A_DRIFT_BASE_HASH/);
 assert.throws(()=>reviewM144A(root,mutate('db/rehearsal/m143/013-audit-read-closure.sql',s=>s+'\n-- changed')),/M144A_DRIFT_PACK_HASH/);
 assert.throws(()=>reviewM144A(root,jsonChange(p=>p.candidate.pack.reverse())),/M144A_DRIFT_PACK_COUNT/);
});
test('M144A cannot advance hosted gate or permit deployment through phase map',()=>{
 assert.throws(()=>reviewM144A(root,jsonChange(p=>p.phases[0].mayDeploy=true)),/M144A_DRIFT_HOSTED_GATES/);
 assert.throws(()=>reviewM144A(root,jsonChange(p=>p.phases[0].gates.pop())),/M144A_DRIFT_HOSTED_GATES/);
 assert.throws(()=>reviewM144A(root,jsonChange(p=>p.checks[0].verified=true)),/M144A_DRIFT_PREFLIGHT_GATES/);
 assert.throws(()=>reviewM144A(root,mutate('db/rehearsal/m143/operational-handoff.json',s=>{const h=JSON.parse(s);h.hostedGates[0].passed=true;return JSON.stringify(h);})),/M144A_DRIFT_HOSTED_GATES/);
});
test('M144A production URL or non-preview guard change is source drift',()=>{
 assert.throws(()=>reviewM144A(root,mutate('server/api/_lib/operatorHealthM143.js',s=>s.replace('jbalmcdlclnipljkurpe','qsrkbfxhlhmwsekwcxkx'))),/M144A_DRIFT_PREVIEW_GUARD/);
});
test('M144A CLI review success is not readiness: require-ready exits 2, unknown args exit 1',()=>{
 const f=fileURLToPath(new URL('../scripts/m144a-staging-preflight.mjs',import.meta.url));
 const ok=spawnSync(process.execPath,[f],{encoding:'utf8'});assert.equal(ok.status,0,ok.stderr);assert.equal(JSON.parse(ok.stdout).decision,'BLOCKED');
 const blocked=spawnSync(process.execPath,[f,'--require-ready'],{encoding:'utf8'});assert.equal(blocked.status,2,blocked.stderr);assert.equal(JSON.parse(blocked.stdout).stagingReady,false);
 const unknown=spawnSync(process.execPath,[f,'--deploy'],{encoding:'utf8'});assert.equal(unknown.status,1);assert.match(unknown.stderr,/M144A_DRIFT_ARGUMENT/);
});
