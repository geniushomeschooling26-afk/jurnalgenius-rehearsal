// M-139 source and audit gate: no network, installation, secrets or deployment.
// CI runs npm audit on the actual committed lockfile; this module validates it.
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {isDeepStrictEqual} from 'node:util';
import {reviewDependencies} from './m137-dependency-audit.mjs';
const ROOT=fileURLToPath(new URL('../',import.meta.url));
const fail=code=>{throw Error('M139_DEPENDENCY_SECURITY_'+code);};
const check=(ok,code)=>{if(!ok)fail(code);};
const exact=/^\d+\.\d+\.\d+$/;
export function reviewDependencyLock(root=ROOT){
 const read=p=>JSON.parse(readFileSync(join(root,p),'utf8'));
 const pkg=read('package.json'),lock=read('package-lock.json'),m=read('tests/fixtures/m139-dependency-security.json');
 const w=read('tests/fixtures/m095-source-writer-cutover-gates.json'),a=read('tests/fixtures/m090-archive-security-release-gates.json');
 check(m.milestone==='M-139'&&m.productionReady===false&&m.activateWriters===false&&m.auditPolicy.fullMax===0&&m.auditPolicy.runtimeMax===0&&m.auditPolicy.forceFix===false&&m.auditPolicy.ignoreScripts===true,'POLICY');
 check(w.productionReady===false&&w.activateWriters===false&&w.surfaceGates.length===10&&w.surfaceGates.every(g=>g.productionApproved===false)&&a.productionReady===false&&Object.keys(a.releaseGates).length===14&&Object.values(a.releaseGates).every(v=>v===false),'RELEASE_GATES');
 check(lock.lockfileVersion===3&&pkg.engines.node==='24.x'&&lock.packages[''].engines.node===pkg.engines.node,'LOCK_NODE');
 const sdk=read('tests/fixtures/m144a3s2-sdk-lock.json');
 check(sdk.milestone==='M-144A3-S2'&&sdk.resolutionRun===43402970538&&sdk.productionReady===false&&sdk.activateWriters===false&&sdk.version==='2.119.0'&&Object.keys(sdk.addedRuntimePackages).length===9,'SDK_REVIEW');
 const expectedRoot={...m.runtimeRoot,'@supabase/supabase-js':sdk.version};
 check(isDeepStrictEqual(sdk.runtimeRoot,expectedRoot)&&isDeepStrictEqual(pkg.dependencies,expectedRoot)&&isDeepStrictEqual(lock.packages[''].dependencies,expectedRoot),'RUNTIME_ROOT');
 check(lock.packages['node_modules/@supabase/supabase-js']?.version===sdk.version&&Object.keys(sdk.addedRuntimePackages).every(k=>!(k in m.runtimePackages)&&!sdk.addedRuntimePackages[k].dev),'SDK_PIN');
 const runtime=Object.fromEntries(Object.entries(lock.packages).filter(([k,v])=>k&&!v.dev));
 check(isDeepStrictEqual(runtime,{...m.runtimePackages,...sdk.addedRuntimePackages}),'RUNTIME_GRAPH');
 check(isDeepStrictEqual(pkg.devDependencies,m.directDev)&&isDeepStrictEqual(lock.packages[''].devDependencies,m.directDev)&&Object.keys(m.directDev).length===2,'DIRECT_DEV');
 check(!pkg.overrides&&!pkg.resolutions&&Object.values(m.directDev).every(v=>exact.test(v)),'PINNING');
 for(const [name,v] of Object.entries(m.directDev))check(lock.packages['node_modules/'+name]?.version===v,'DIRECT_LOCK');
 check(m.remediated.length===8&&new Set(m.remediated.map(x=>x.name)).size===8&&m.remediated.every(x=>x.from!==x.to&&lock.packages['node_modules/'+x.name]?.version===x.to&&lock.packages['node_modules/'+x.name]?.dev===true),'REMEDIATED_VERSIONS');
 check(m.changed.every(x=>x.from!==x.to&&lock.packages[x.path]?.version===x.to&&lock.packages[x.path]?.dev===true)&&m.added.every(k=>lock.packages[k]?.dev===true)&&m.removed.length===0,'DEV_ONLY_DIFF');
 for(const [path,v] of Object.entries(lock.packages)){
  if(!path)continue;
  check(path.startsWith('node_modules/')&&typeof v.version==='string'&&typeof v.resolved==='string'&&v.resolved.startsWith(m.registry)&&typeof v.integrity==='string'&&/^sha512-[A-Za-z0-9+/]+={0,2}$/.test(v.integrity)&&!v.link,'REGISTRY_INTEGRITY');
 }
 return {milestone:'M-139',auditStatus:'LOCK_CONTRACT_PASS',decision:'BLOCKED',productionReady:false,activateWriters:false,lock,remediated:m.remediated,changedDevNodes:m.changed.length,addedDevNodes:m.added.length,runtimeNodes:Object.keys(runtime).length};
}
export function requireCleanDependencyAudit(full,runtime,lock,fullExit,runtimeExit){
 const report=reviewDependencies(full,runtime,lock,fullExit,runtimeExit);
 check(report.full.total===0&&report.runtime.total===0,'ADVISORIES_REMAIN');
 return {milestone:'M-139',auditStatus:'PASS_DEPENDENCY_ADVISORY_GATE',decision:'BLOCKED',productionReady:false,activateWriters:false,full:report.full,runtime:report.runtime,note:'Actual npm registry advisory evidence only; not hosted or release approval.'};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 try{
  const args=process.argv.slice(2),{lock,...result}=reviewDependencyLock();
  if(args.length===1&&args[0]==='--lock-only')console.log(JSON.stringify(result,null,2));
  else{
   check(args.length===4&&/^[01]$/.test(args[2])&&/^[01]$/.test(args[3]),'ARGUMENT');
   console.log(JSON.stringify(requireCleanDependencyAudit(JSON.parse(readFileSync(args[0],'utf8')),JSON.parse(readFileSync(args[1],'utf8')),lock,Number(args[2]),Number(args[3])),null,2));
  }
 }catch(e){console.error('M139_GATE_FAILED: '+(String(e.message).startsWith('M139_DEPENDENCY_SECURITY_')||String(e.message).startsWith('M137_DEPENDENCY_REPORT_')?e.message:'INVALID_EVIDENCE'));process.exitCode=1;}
}
