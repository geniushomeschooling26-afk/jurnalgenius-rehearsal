import {readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {isDeepStrictEqual as eq} from 'node:util';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {join} from 'node:path';
const ROOT=fileURLToPath(new URL('../',import.meta.url)),P='tests/fixtures/m144b2-r1-candidate-recovery.json',BASE='f0222ce9df668818ca93b56d93f6f74eb5886f60',FILES=[".github/workflows/m144b2-r1-candidate-recovery.yml","docs/counselor-reports/m144b2-r1-candidate-recovery.md","scripts/m144b2-r1-candidate-recovery.sh","scripts/m144b2-r1-dependency-audit.mjs","tests/fixtures/m144b2-r1-candidate-recovery.json","tests/hosted-auth/m144b2-r1-candidate-recovery.test.mjs","tests/m144b2-r1-candidate-state.sql","tests/m144b2-r1-restored-lifecycle.sql"];
const read=p=>readFileSync(join(ROOT,p)),c=JSON.parse(read(P));
const check=(x,k)=>{if(!x)throw Error('M144B2_R1_'+k);};
const git=(...a)=>execFileSync('git',['-C',ROOT,...a],{encoding:'utf8'}).trim();
const blob=b=>createHash('sha1').update('blob '+b.length+'\0').update(b).digest('hex');
export function validatePackOrder(order){check(eq(order,c.packs.map(x=>x.id)),'PACK_ORDER');return true;}
export function auditSource(){
 check(c.baseline===BASE&&git('rev-parse',BASE+'^{tree}')===c.baselineTree,'BASELINE');
 check(eq(git('diff','--no-renames','--name-only',BASE,'HEAD').split('\n').filter(Boolean).sort(),FILES),'DELTA');
 for(const p of FILES)check(git('diff','--no-renames','--name-status',BASE,'HEAD','--',p)==='A\t'+p,'ADDITIONS');
 for(const [p,id] of Object.entries(c.protectedObjects))check(git('rev-parse',BASE+':'+p)===id&&git('rev-parse','HEAD:'+p)===id,'PROTECTED');
 check(c.baselineMigrations.length===14&&c.packs.length===13,'COUNT');
 for(const b of c.baselineMigrations)check(createHash('sha256').update(read(b.path)).digest('hex')===b.sha256,'BASELINE_BYTES');
 check(blob(read(c.preamble.path))===c.preamble.gitBlob,'PREAMBLE');
 c.packs.forEach((p,i)=>{check(p.id===i+1&&eq(p.requires,i===0?['baseline','pg17_preamble']:[i])&&blob(read(p.path))===p.gitBlob,'PACK_BYTES_OR_DEPENDENCY');});
 validatePackOrder(c.packs.map(p=>p.id));check(c.hostedChecksVerified===0&&c.hostedChecksTotal===13&&c.hostedAccessAuthorized===false&&Object.values(c.flags).every(x=>x===false),'HOLD');
 check(git('status','--porcelain')==='','CLEAN');
 return {decision:'DISPOSABLE_SOURCE_PASS_HOSTED_BLOCKED',baseline:BASE,protectedObjects:Object.keys(c.protectedObjects).length,baselineMigrations:14,packs:13,hostedChecksVerified:0,hostedAccessAuthorized:false,...c.flags};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){const mode=process.argv[2];if(mode==='--pack-paths'){auditSource();console.log(c.packs.map(x=>x.path).join('\n'));}else if(mode==='--baseline-paths'){auditSource();console.log(c.baselineMigrations.map(x=>x.path).join('\n'));}else if(mode==='--check'){console.log(JSON.stringify(auditSource(),null,2));}else throw Error('M144B2_R1_ARGS');}
