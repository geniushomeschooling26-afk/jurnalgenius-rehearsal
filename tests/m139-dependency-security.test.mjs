import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {reviewDependencyLock,requireCleanDependencyAudit} from '../scripts/m139-dependency-security.mjs';
const read=p=>readFileSync(new URL(p,import.meta.url),'utf8');
const plan=JSON.parse(read('./fixtures/m139-dependency-security.json'));
const empty={auditReportVersion:2,vulnerabilities:{},metadata:{vulnerabilities:{info:0,low:0,moderate:0,high:0,critical:0,total:0}}};
test('M-139 committed npm lock pins compatible Vite and React plugin; historical runtime graph plus exact reviewed SDK extension',()=>{
 const r=reviewDependencyLock();assert.equal(r.auditStatus,'LOCK_CONTRACT_PASS');assert.equal(r.productionReady,false);
 assert.equal(r.lock.packages['node_modules/vite'].version,'7.3.8');
 assert.equal(r.lock.packages['node_modules/@vitejs/plugin-react'].version,'4.7.0');
 assert.equal(r.lock.packages['node_modules/react'].version,'18.3.1');
 assert.equal(r.lock.packages['node_modules/react-dom'].version,'18.3.1');
 assert.match(r.lock.packages['node_modules/@vitejs/plugin-react'].peerDependencies.vite,/\^7\.0\.0/);
 assert.equal(r.remediated.length,8);assert.ok(r.changedDevNodes>=8);assert.equal(r.runtimeNodes,14);assert.equal(r.lock.packages['node_modules/@supabase/supabase-js'].version,'2.119.0');
});
test('M-139 all eight advisory packages have new pinned lock versions; registry and integrity are checked',()=>{
 const r=reviewDependencyLock();const versions=Object.fromEntries(r.remediated.map(x=>[x.name,x.to]));
 assert.deepEqual(versions,{vite:'7.3.8',esbuild:'0.28.2',browserslist:'4.29.5',nanoid:'3.3.20',postcss:'8.5.32','source-map-js':'1.2.2','baseline-browser-mapping':'2.11.36','@babel/core':'7.29.13'});
 assert.equal(plan.removed.length,0);assert.ok(plan.added.every(k=>r.lock.packages[k].dev===true));
});
test('M-139 requires fresh zero-count full and omit-dev audits; does not approve release',()=>{
 const {lock}=reviewDependencyLock();const r=requireCleanDependencyAudit(empty,empty,lock,0,0);
 assert.equal(r.auditStatus,'PASS_DEPENDENCY_ADVISORY_GATE');assert.equal(r.full.total,0);assert.equal(r.runtime.total,0);
 assert.equal(r.decision,'BLOCKED');assert.equal(r.activateWriters,false);
});
test('M-139 any advisory or invalid audit evidence fails gate, even low or dev-only',()=>{
 const {lock}=reviewDependencyLock();
 const v={auditReportVersion:2,vulnerabilities:{vite:{name:'vite',severity:'low',isDirect:true,range:'*',nodes:['node_modules/vite'],via:[{title:'Synthetic advisory',url:'https://example.invalid/advisory',range:'*',severity:'low'}],fixAvailable:false}},metadata:{vulnerabilities:{info:0,low:1,moderate:0,high:0,critical:0,total:1}}};
 assert.throws(()=>requireCleanDependencyAudit(v,empty,lock,1,0),/M139_DEPENDENCY_SECURITY_ADVISORIES_REMAIN/);
 assert.throws(()=>requireCleanDependencyAudit(empty,empty,lock,1,0),/M137_DEPENDENCY_REPORT_AUDIT_EXIT_OR_COUNT/);
 assert.throws(()=>requireCleanDependencyAudit({error:{code:'E502'}},empty,lock,1,0),/M137_DEPENDENCY_REPORT_SCHEMA/);
});
test('M-139 CI verifies committed lock with ignored lifecycle scripts, strict audit, browser and Docker regressions',()=>{
 const wf=read('../.github/workflows/m126-disposable-verification.yml'),candidate=read('../.github/workflows/m139-lockfile-candidate.yml');
 assert.match(wf,/npm ci --ignore-scripts/);assert.match(wf,/npm audit --omit=dev --json/);assert.match(wf,/m139-dependency-security\.mjs/);
 assert.match(wf,/npm run qa:offline/);assert.match(wf,/npm run build/);assert.match(wf,/m077-local-postgrest-smoke\.ps1/);
 assert.match(wf,/m131-browser-disabled\.spec\.mjs/);assert.match(wf,/m133-browser\.spec\.mjs/);
 assert.match(candidate,/npm install --save-dev --save-exact --package-lock-only --ignore-scripts/);
 assert.match(candidate,/permissions:\n  contents: read/);assert.doesNotMatch(candidate,/--force|git push|secrets\.|supabase db push|vercel deploy/);
 assert.match(read('../package.json'),/m139-dependency-security\.test\.mjs/);
});
test('M-139 no writer or archive release approval and historical dependency evidence is preserved',()=>{
 const historic=JSON.parse(read('../docs/counselor-reports/m137-dependency-audit-evidence.json'));
 assert.equal(historic.full.total,8);assert.equal(historic.runtime.total,0);
 assert.equal(plan.productionReady,false);assert.equal(plan.activateWriters,false);
 const w=JSON.parse(read('./fixtures/m095-source-writer-cutover-gates.json')),a=JSON.parse(read('./fixtures/m090-archive-security-release-gates.json'));
 assert.equal(w.surfaceGates.filter(g=>g.productionApproved).length,0);assert.equal(w.surfaceGates.length,10);
 assert.equal(Object.values(a.releaseGates).filter(Boolean).length,0);assert.equal(Object.keys(a.releaseGates).length,14);
});
