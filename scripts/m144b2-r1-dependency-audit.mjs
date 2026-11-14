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

// Only three observed CHECK renderings: PostgreSQL flattens associative AND on restore.
// No generic parenthesis stripping, SQL rewriting, or constraint omission.
const checks=[
 ["staff_identities_provider_subject_check","provider_subject",160,"^[a-zA-Z0-9:._-]+$"],
 ["m045_oidc_attempts_issuer_check","issuer",512,"^https://"],
 ["m045_oidc_attempts_redirect_uri_check","redirect_uri",512,"^https://"]
];
export function normalizeSchemaDump(input){
 let out=input;
 for(const [name,col,max,pattern] of checks){
  const a="(length("+col+") >= 12)",b="(length("+col+") <= "+max+")",z="("+col+" ~ '"+pattern+"'::text)";
  const nested="    CONSTRAINT "+name+" CHECK ((("+a+" AND "+b+") AND "+z+")),";
  const flat="    CONSTRAINT "+name+" CHECK (("+a+" AND "+b+" AND "+z+")),";
  out=out.split('\n').map(line=>line===nested?flat:line).join('\n');
 }
 // Only contiguous exact fixture GRANT lines, for same default ACL owner/schema/type.
 // Sorting retains duplicates, grantors, rights, and every other line.
 return out.replace(/(?:^ALTER DEFAULT PRIVILEGES FOR ROLE supabase_admin IN SCHEMA public GRANT ALL ON (?:SEQUENCES|FUNCTIONS|TABLES) TO (?:postgres|anon|authenticated|service_role);\n)+/gm,block=>{
  const lines=block.trimEnd().split('\n'),types=new Set(lines.map(x=>x.match(/ ON (SEQUENCES|FUNCTIONS|TABLES) TO /)[1]));
  return types.size===1?lines.sort().join('\n')+'\n':block;
 });
}
// PostgreSQL ACL arrays are unordered sets of grantor/grantee/privilege tuples.
// Keep every item, including duplicate items and grant options. Unrecognized syntax remains byte-exact.
function canonicalAcl(value){
 if(typeof value!=='string'||!/^\{(?:[a-z_0-9]*=[a-zA-Z*]+\/[a-z_0-9]+)(?:,[a-z_0-9]*=[a-zA-Z*]+\/[a-z_0-9]+)*\}$/.test(value))return value;
 return '{'+value.slice(1,-1).split(',').sort().join(',')+'}';
}
export function normalizeCatalog(input){
 const v=JSON.parse(input);
 for(const group of ['tables','functions','default_acl'])for(const x of v[group]??[])x.acl=canonicalAcl(x.acl);
 // PG17 table acldefault('r', owner): full owner privileges including MAINTAIN.
 // NULL means built-in defaults, not an empty ACL. Only exact owner-only default is equivalent.
 for(const x of v.tables??[])if(x.owner==='postgres'&&x.acl==='{postgres=arwdDxtm/postgres}')x.acl=null;
 for(const x of v.constraints??[]){
  for(const [name,col,max,pattern] of checks){
   if(x.name!==name||!['staff_identities','m045_oidc_attempts'].includes(x.table))continue;
   const a="(length("+col+") >= 12)",b="(length("+col+") <= "+max+")",z="("+col+" ~ '"+pattern+"'::text)";
   const nested="CHECK ((("+a+" AND "+b+") AND "+z+"))",flat="CHECK (("+a+" AND "+b+" AND "+z+"))";
   if(x.definition===nested)x.definition=flat;
  }
 }
 return JSON.stringify(v)+'\n';
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){const mode=process.argv[2];if(mode==='--normalize-schema'){process.stdout.write(normalizeSchemaDump(readFileSync(process.argv[3],'utf8')));}else if(mode==='--normalize-catalog'){process.stdout.write(normalizeCatalog(readFileSync(process.argv[3],'utf8')));}else if(mode==='--pack-paths'){auditSource();console.log(c.packs.map(x=>x.path).join('\n'));}else if(mode==='--baseline-paths'){auditSource();console.log(c.baselineMigrations.map(x=>x.path).join('\n'));}else if(mode==='--check'){console.log(JSON.stringify(auditSource(),null,2));}else throw Error('M144B2_R1_ARGS');}
