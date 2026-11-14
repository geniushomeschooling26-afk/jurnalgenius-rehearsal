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
