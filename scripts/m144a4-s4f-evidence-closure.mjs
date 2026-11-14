// Source-only final closure, never hosted authorization.
import {readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {join} from 'node:path';
import {isDeepStrictEqual as eq} from 'node:util';
const ROOT=fileURLToPath(new URL('../',import.meta.url)),BASE='dc209c08d424feb3a81981f0ac8b6acd46922fd6',TREE='88d790d578bcc1bbfc47839e5b255a07cc2911ea',P='tests/fixtures/m144a4-s4f-final-evidence.json',PINS={"tests/fixtures/m144a4-s4f-final-evidence.json":"3425368f01c830aefdc7c8202c42e1d6d6798d6f","docs/counselor-reports/m144a4-s4f-final-evidence.md":"6241759a281fe421fd4471055136e4423e0bcf97"},FILES=[".github/workflows/m144a4-s4f-evidence-closure.yml","docs/counselor-reports/m144a4-s4f-final-evidence.md","scripts/m144a4-s4f-evidence-closure.mjs","tests/fixtures/m144a4-s4f-final-evidence.json","tests/hosted-auth/m144a4-s4f-evidence-closure.test.mjs"];
const check=(ok,c)=>{if(!ok)throw Error('M144A4_S4F_CLOSURE_'+c);};
const git=(root,...a)=>execFileSync('git',['-C',root,...a],{encoding:'utf8',stdio:['ignore','pipe','ignore']}).trim();
const read=(root,p)=>readFileSync(join(root,p),'utf8');
function blob(s){const b=Buffer.from(s);return createHash('sha1').update('blob '+b.length+'\0').update(b).digest('hex');}
const manifest=JSON.parse(read(ROOT,P));
check(blob(read(ROOT,P))===PINS[P],'PIN');
export function validateEvidence(v){
 check(eq(v,manifest),'MANIFEST');
 check(v.testedCandidate===BASE&&v.testedTree===TREE&&v.decision==='FINAL_PASS_DISPOSABLE_ONLY_HOSTED_BLOCKED'&&v.runs.length===4&&v.runs.every(r=>r.status==='completed'&&r.conclusion==='success'&&r.jobConclusion==='success'&&r.attempt===1&&r.testCountsVerified===true)&&v.runs[3].sha===BASE,'RUNS');
 check(v.hostedChecksVerified===0&&v.hostedChecksTotal===13&&v.hostedOperationsExecuted===0&&v.hostedAccessAuthorized===false&&v.hostedEvidenceEligible===false&&v.gatePromotionAllowed===false&&Object.values(v.flags).every(x=>x===false),'HOLD');
 return {structureValid:true,hostedAccessAuthorized:false,gatePromotionAllowed:false};
}
export function verifySource(root=ROOT){
 const v=JSON.parse(read(root,P));validateEvidence(v);
 check(git(root,'rev-parse',BASE+'^{tree}')===TREE,'BASE_TREE');
 check(eq(git(root,'diff','--no-renames','--name-only',BASE,'HEAD').split('\n').filter(Boolean).sort(),FILES),'DELTA');
 for(const f of FILES)check(git(root,'diff','--no-renames','--name-status',BASE,'HEAD','--',f)==='A\t'+f,'ADDITIONS_ONLY');
 for(const [f,id] of Object.entries(PINS))check(git(root,'rev-parse','HEAD:'+f)===id&&blob(read(root,f))===id,'PIN');
 for(const [f,id] of Object.entries(v.protectedObjects))check(git(root,'rev-parse',BASE+':'+f)===id&&git(root,'rev-parse','HEAD:'+f)===id,'PROTECTED_OBJECT');
 for(const r of v.runs)check(git(root,'rev-parse',r.sha+'^{tree}')===r.tree,'TESTED_TREE');
 check(git(root,'status','--porcelain')==='','CLEAN_TREE');
 return {milestone:v.milestone,auditStatus:'PASS_FINAL_DISPOSABLE_EVIDENCE_CLOSURE',decision:v.decision,testedCandidate:BASE,sourceCandidate:git(root,'rev-parse','HEAD'),runs:v.runs.length,protectedObjects:Object.keys(v.protectedObjects).length,hostedChecksVerified:0,hostedChecksTotal:13,hostedOperationsExecuted:0,hostedAccessAuthorized:false,hostedEvidenceEligible:false,gatePromotionAllowed:false,...v.flags};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){try{const a=process.argv.slice(2);check(a.length===0||a.length===1&&a[0]==='--require-authorized','ARGS');console.log(JSON.stringify(verifySource(),null,2));if(a.length)process.exitCode=2;}catch(e){console.error(/^M144A4_S4F_CLOSURE_[A-Z_]+$/.test(e.message)?e.message:'M144A4_S4F_CLOSURE_UNAVAILABLE');process.exitCode=1;}}
