import {readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {isDeepStrictEqual as eq} from 'node:util';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {join} from 'node:path';
const root=fileURLToPath(new URL('../',import.meta.url)),base='e3daf48fb90b45ed3d5f92afd9d11562104fd6a7',P='tests/fixtures/m144b3-final-database-evidence.json',pins={"tests/fixtures/m144b3-final-database-evidence.json":"b6f49ba811c47ce74e7ce28178da531c64513945","docs/counselor-reports/m144b3-final-database-evidence.md":"3c6fa8d221fd83563b37ccf4ad053ca332bbe5f3"},paths=[".github/workflows/m144b3-final-database-evidence.yml","docs/counselor-reports/m144b3-final-database-evidence.md","scripts/m144b3-final-database-evidence.mjs","tests/fixtures/m144b3-final-database-evidence.json","tests/hosted-auth/m144b3-final-database-evidence.test.mjs"];
const read=p=>readFileSync(join(root,p)),blob=b=>createHash('sha1').update('blob '+b.length+'\0').update(b).digest('hex'),check=(x,k)=>{if(!x)throw Error('M144B3_CLOSURE_'+k);},git=(...a)=>execFileSync('git',['-C',root,...a],{encoding:'utf8'}).trim();
check(blob(read(P))===pins[P],'MANIFEST_PIN');
const canonical=JSON.parse(read(P));
export function validate(v){
 check(eq(v,canonical),'EVIDENCE');
 check(v.hostedChecksVerified===0&&v.hostedChecksTotal===13&&v.hostedOperationsExecuted===0&&v.hostedAccessAuthorized===false&&v.hostedEvidenceEligible===false&&v.gatePromotionAllowed===false&&Object.values(v.flags).every(x=>x===false),'HOLD');
 return {decision:v.decision,hostedAccessAuthorized:false,gatePromotionAllowed:false};
}
export function audit(){
 const v=JSON.parse(read(P));validate(v);
 check(v.testedCandidate===base&&git('rev-parse',base+'^{tree}')===v.testedTree,'TREE');
 check(git('rev-parse','HEAD^')===base,'PARENT');
 check(eq(git('diff','--no-renames','--name-only',base,'HEAD').split('\n').sort(),paths),'DELTA');
 for(const p of paths)check(git('diff','--no-renames','--name-status',base,'HEAD','--',p)==='A\t'+p,'ADD');
 for(const [p,id] of Object.entries(pins))check(blob(read(p))===id&&git('rev-parse','HEAD:'+p)===id,'PIN');
 for(const [p,id] of Object.entries(v.protectedObjects))check(git('rev-parse',base+':'+p)===id&&git('rev-parse','HEAD:'+p)===id,'PROTECTED');
 for(const r of v.runs)check(git('rev-parse',r.sha+'^{tree}')===r.tree,'RUN_TREE');
 check(git('status','--porcelain')==='','CLEAN');
 return {decision:v.decision,protectedObjects:Object.keys(v.protectedObjects).length,runs:v.runs.length,jobs:v.runs.reduce((n,r)=>n+r.jobs.length,0),hostedChecksVerified:0,hostedChecksTotal:13,hostedAccessAuthorized:false,gatePromotionAllowed:false,...v.flags};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){const args=process.argv.slice(2);check(args.length===0||args.length===1&&args[0]==='--require-authorized','ARGS');console.log(JSON.stringify(audit(),null,2));if(args.length)process.exitCode=2;}
