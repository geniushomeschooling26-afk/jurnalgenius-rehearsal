// M-137 normalize two actual npm audit v2 reports. No package installation,
// secrets, registry calls or automatic remediation here. CI collects reports.
import {readFileSync} from 'node:fs';
import {fileURLToPath,pathToFileURL} from 'node:url';
const SEVERITIES=['info','low','moderate','high','critical'];
function check(ok,code){if(!ok)throw Error('M137_DEPENDENCY_REPORT_'+code);}
const object=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
export function summarizeAudit(report,lock,scope,exitCode){
  check(object(report)&&report.auditReportVersion===2&&!report.error&&object(report.vulnerabilities)&&object(report.metadata?.vulnerabilities),'SCHEMA');
  check(object(lock?.packages)&&lock.lockfileVersion===3&&['full','runtime'].includes(scope),'LOCK_SCOPE');
  const m=report.metadata.vulnerabilities,counts=Object.fromEntries(SEVERITIES.map(s=>[s,0]));
  check(SEVERITIES.every(s=>Number.isSafeInteger(m[s])&&m[s]>=0)&&Number.isSafeInteger(m.total),'COUNTS');
  const vulnerabilities=Object.entries(report.vulnerabilities).sort(([a],[b])=>a.localeCompare(b)).map(([name,v])=>{
    check(object(v)&&v.name===name&&SEVERITIES.includes(v.severity)&&Array.isArray(v.nodes)&&v.nodes.length>0&&Array.isArray(v.via),'ENTRY');
    counts[v.severity]++;
    const nodes=v.nodes.map(path=>{
      const entry=lock.packages[path];
      check(typeof path==='string'&&path.startsWith('node_modules/')&&object(entry)&&typeof entry.version==='string','UNLOCKED_NODE');
      return {path,version:entry.version,devOnly:entry.dev===true};
    });
    const via=v.via.map(a=>{
      if(typeof a==='string')return {dependency:a};
      check(object(a)&&typeof a.title==='string'&&typeof a.url==='string'&&typeof a.range==='string','ADVISORY');
      return {title:a.title,url:a.url,range:a.range,severity:a.severity??null};
    });
    const fix=v.fixAvailable;
    check(typeof fix==='boolean'||(object(fix)&&typeof fix.name==='string'&&typeof fix.version==='string'&&typeof fix.isSemVerMajor==='boolean'),'FIX');
    return {name,severity:v.severity,direct:v.isDirect===true,range:v.range,nodes,via,fixAvailable:fix};
  });
  check(SEVERITIES.every(s=>counts[s]===m[s])&&vulnerabilities.length===m.total&&
    (m.total===0?exitCode===0:exitCode===1),'AUDIT_EXIT_OR_COUNT');
  return {scope,total:m.total,counts,vulnerabilities};
}
export function reviewDependencies(full,runtime,lock,fullExit,runtimeExit){
  const all=summarizeAudit(full,lock,'full',fullExit),prod=summarizeAudit(runtime,lock,'runtime',runtimeExit);
  check(prod.vulnerabilities.every(v=>all.vulnerabilities.some(a=>a.name===v.name)),'RUNTIME_SUBSET');
  return {milestone:'M-137',auditStatus:'PASS_REVIEW_ONLY',decision:'BLOCKED',productionReady:false,
    registryEvidenceOnly:true,automaticFixApplied:false,full:all,runtime:prod,
    note:'Omit-dev excludes development dependencies, not build/CI supply-chain risk. Validate patches and rerun tests before release.'};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  try{
    const [full,runtime,fullExit,runtimeExit,...extra]=process.argv.slice(2);
    check(full&&runtime&&extra.length===0&&/^[01]$/.test(fullExit)&&/^[01]$/.test(runtimeExit),'ARGUMENT');
    const lock=JSON.parse(readFileSync(fileURLToPath(new URL('../package-lock.json',import.meta.url)),'utf8'));
    console.log(JSON.stringify(reviewDependencies(JSON.parse(readFileSync(full,'utf8')),JSON.parse(readFileSync(runtime,'utf8')),lock,Number(fullExit),Number(runtimeExit)),null,2));
  }catch(e){console.error('M137_DEPENDENCY_AUDIT_FAILED: '+(String(e.message).startsWith('M137_DEPENDENCY_REPORT_')?e.message:'INVALID_REPORT'));process.exitCode=1;}
}
