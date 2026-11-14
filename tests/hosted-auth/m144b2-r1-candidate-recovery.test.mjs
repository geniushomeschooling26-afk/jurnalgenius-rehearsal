import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';import {execFileSync} from 'node:child_process';import {auditSource,validatePackOrder,normalizeSchemaDump,normalizeCatalog} from '../../scripts/m144b2-r1-dependency-audit.mjs';
const read=p=>readFileSync(new URL('../../'+p,import.meta.url),'utf8'),c=JSON.parse(read('tests/fixtures/m144b2-r1-candidate-recovery.json'));
test('exact immutable baseline and protected source',()=>{const r=auditSource();assert.equal(r.baselineMigrations,14);assert.equal(r.packs,13);assert.equal(r.hostedAccessAuthorized,false);});
test('dependency graph enforces exact reviewed prefix order',()=>{const order=c.packs.map(x=>x.id);assert.equal(validatePackOrder(order),true);for(const x of [order.slice(1),order.slice(0,-1),[...order,13],[...order].reverse(),[1,3,2,...order.slice(3)]])assert.throws(()=>validatePackOrder(x),/PACK_ORDER/);});
test('historical B1/B2 actual rehearsal evidence pinned; no rerun claim',()=>{assert.deepEqual([c.historical.pg17Job,c.historical.pg16Job,c.historical.baselineRecoveryJob,c.historical.m077Job],[132317333030,132317333036,132317332952,132317332923]);assert.equal(c.historical.existingB2,'FINAL_PASS_DISPOSABLE');assert.equal(c.runtimeCandidate,'f47ec589dcbd85106fc1ee706098890271e1cc00');});
test('disposable guards and candidate restore retains ownership and ACL',()=>{execFileSync('bash',['-n','scripts/m144b2-r1-candidate-recovery.sh']);const s=read('scripts/m144b2-r1-candidate-recovery.sh');for(const x of ['--network none','--roles-only --no-role-passwords','--exit-on-error --single-transaction','M144B2_R1_MISSING_DEPENDENCY_ROLLBACK_PASS','M144B2_R1_NONIDEMPOTENT_REPLAY_ROLLBACK_PASS','M144B2_R1_RESTORE_CONFLICT_ATOMIC_ROLLBACK_PASS','compare candidate restored','compare candidate sourcefinal','compare candidate afterprobe'])assert.ok(s.includes(x),x);assert.doesNotMatch(s,/--no-owner|--no-acl|--disable-triggers|--clean\b/);});
test('all held controls remain false and no automatic migrations',()=>{assert.equal(c.hostedChecksVerified,0);assert.equal(c.hostedChecksTotal,13);assert.ok(Object.values(c.flags).every(x=>x===false));assert.equal(c.hostedAccessAuthorized,false);assert.ok(c.packs.every(p=>p.path.startsWith('db/rehearsal/m143/')));});

test('only observed associative AND formatting is equivalent',()=>{
 const a="    CONSTRAINT staff_identities_provider_subject_check CHECK ((((length(provider_subject) >= 12) AND (length(provider_subject) <= 160)) AND (provider_subject ~ '^[a-zA-Z0-9:._-]+$'::text))),";
 const b="    CONSTRAINT staff_identities_provider_subject_check CHECK (((length(provider_subject) >= 12) AND (length(provider_subject) <= 160) AND (provider_subject ~ '^[a-zA-Z0-9:._-]+$'::text))),";
 assert.equal(normalizeSchemaDump(a),b);
 for(const change of [a.replace('160','161'),a.replace(' AND ',' OR '),a.replace('staff_identities_provider_subject_check','other_check')])assert.notEqual(normalizeSchemaDump(change),b);
});
test('default ACL order only, never grant removal or privilege drift',()=>{
 const a='ALTER DEFAULT PRIVILEGES FOR ROLE supabase_admin IN SCHEMA public GRANT ALL ON TABLES TO postgres;\n',b=a.replace('TO postgres','TO anon');
 assert.equal(normalizeSchemaDump(a+b),normalizeSchemaDump(b+a));
 assert.notEqual(normalizeSchemaDump(a+b),normalizeSchemaDump(a));
 assert.notEqual(normalizeSchemaDump(a+b),normalizeSchemaDump(a+b.replace('GRANT ALL','GRANT SELECT')));
 const x={default_acl:[{owner:'supabase_admin',schema:'public',type:'r',acl:'{postgres=arwdDxt/supabase_admin,anon=arwdDxt/supabase_admin}'}]};
 const y=structuredClone(x);y.default_acl[0].acl='{anon=arwdDxt/supabase_admin,postgres=arwdDxt/supabase_admin}';
 assert.equal(normalizeCatalog(JSON.stringify(x)),normalizeCatalog(JSON.stringify(y)));
 y.default_acl[0].acl='{anon=r/supabase_admin,postgres=arwdDxt/supabase_admin}';
 assert.notEqual(normalizeCatalog(JSON.stringify(x)),normalizeCatalog(JSON.stringify(y)));
});

test('catalog canonicalization preserves grantor, grant option, PUBLIC and duplicate entries',()=>{
 const a={tables:[{table:'t',acl:'{=r/postgres,service_role=r*/postgres,anon=r/postgres}'}],functions:[],default_acl:[]};
 const b=structuredClone(a);b.tables[0].acl='{anon=r/postgres,=r/postgres,service_role=r*/postgres}';
 assert.equal(normalizeCatalog(JSON.stringify(a)),normalizeCatalog(JSON.stringify(b)));
 for(const acl of ['{anon=r/postgres,=r/postgres,service_role=r/postgres}','{anon=r/postgres,=r/postgres,service_role=r*/anon}','{anon=r/postgres,service_role=r*/postgres}','{anon=r/postgres,anon=r/postgres,=r/postgres,service_role=r*/postgres}']){
  b.tables[0].acl=acl;assert.notEqual(normalizeCatalog(JSON.stringify(a)),normalizeCatalog(JSON.stringify(b)));
 }
});
test('public constraint catalog normalizes only exact equivalent CHECK expression',()=>{
 const a={constraints:[{table:'m045_oidc_attempts',name:'m045_oidc_attempts_issuer_check',definition:"CHECK ((((length(issuer) >= 12) AND (length(issuer) <= 512)) AND (issuer ~ '^https://'::text)))",validated:true}]};
 const b=structuredClone(a);b.constraints[0].definition="CHECK (((length(issuer) >= 12) AND (length(issuer) <= 512) AND (issuer ~ '^https://'::text)))";
 assert.equal(normalizeCatalog(JSON.stringify(a)),normalizeCatalog(JSON.stringify(b)));
 b.constraints[0].validated=false;assert.notEqual(normalizeCatalog(JSON.stringify(a)),normalizeCatalog(JSON.stringify(b)));
});

test('PG17 null table ACL equals only exact built-in postgres owner defaults',()=>{
 const a={tables:[{table:'audit',owner:'postgres',acl:'{postgres=arwdDxtm/postgres}',rls:true,force:false}]};
 const b=structuredClone(a);b.tables[0].acl=null;
 assert.equal(normalizeCatalog(JSON.stringify(a)),normalizeCatalog(JSON.stringify(b)));
 for(const acl of ['{}','{postgres=arwdDxt/postgres}','{postgres=arwdDxtm/postgres,anon=r/postgres}','{postgres=arwdDxtm*/postgres}','{postgres=arwdDxtm/anon}']){
  b.tables[0].acl=acl;assert.notEqual(normalizeCatalog(JSON.stringify(a)),normalizeCatalog(JSON.stringify(b)));
 }
 b.tables[0].acl=null;b.tables[0].owner='m144_fixture_root';assert.notEqual(normalizeCatalog(JSON.stringify(a)),normalizeCatalog(JSON.stringify(b)));
});
test('extension owner mismatch remains substantive',()=>{
 const a={extensions:[{name:'pgcrypto',owner:'postgres',schema:'extensions',version:'1.3'}]},b=structuredClone(a);
 b.extensions[0].owner='m144_fixture_root';assert.notEqual(normalizeCatalog(JSON.stringify(a)),normalizeCatalog(JSON.stringify(b)));
 const s=read('scripts/m144b2-r1-candidate-recovery.sh');
 assert.ok(s.includes("create extension pgcrypto with schema extensions version '1.3'"));
 assert.ok(s.includes('M144B2_R1_EXTENSION_OWNER_RESTORE_PASS'));
 assert.ok(s.includes('--use-list=/tmp/jg-restore.toc'));
});

test('recovery runner has exactly one complete execution and no trailing generated fragment',()=>{const s=read('scripts/m144b2-r1-candidate-recovery.sh');for(const marker of ['echo M144B2_R1_EXTENSION_OWNER_RESTORE_PASS','echo M144B2_R1_CANDIDATE_RESTORE_EXACT_STATE_PASS','echo M144B2_R1_RESTORE_CONFLICT_ATOMIC_ROLLBACK_PASS','echo M144B2_R1_FINAL_CANDIDATE_RECOVERY_PASS_HOSTED_BLOCKED'])assert.equal(s.split(marker).length,2,marker);assert.ok(s.endsWith('echo M144B2_R1_FINAL_CANDIDATE_RECOVERY_PASS_HOSTED_BLOCKED\n'));});

test('normalization CLI uses completed regular files, not live pipe stdin',()=>{
 const s=read('scripts/m144b2-r1-candidate-recovery.sh');
 assert.ok(s.includes('--normalize-schema "$tmp/schema.input"'));
 assert.ok(s.includes('--normalize-catalog "$tmp/catalog.input"'));
 assert.doesNotMatch(s,/\|\s*node scripts\/m144b2-r1-dependency-audit\.mjs --normalize/);
 const actual=execFileSync(process.execPath,['scripts/m144b2-r1-dependency-audit.mjs','--normalize-schema','tests/m144b2-r1-restored-lifecycle.sql'],{encoding:'utf8'});
 assert.equal(actual,normalizeSchemaDump(read('tests/m144b2-r1-restored-lifecycle.sql')));
});
