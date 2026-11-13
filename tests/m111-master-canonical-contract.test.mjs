// M-111 offline constraints, source alignment, disposable-only guarantees.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {validateTeacherWrite} from '../server/api/_lib/adminTeachers.js';
import {validateSubjectWrite} from '../server/api/_lib/adminSubjects.js';
const read=p=>readFileSync(new URL(p,import.meta.url),'utf8');
const sql=read('./fixtures/m111-master-canonical-db.sql');
const http=read('./m111-master-canonical-postgrest.test.mjs');
const runner=read('../scripts/m077-local-postgrest-smoke.ps1');
const pkg=JSON.parse(read('../package.json'));
const docs=read('../docs/counselor-reports/m111-master-canonical-db.md');
const gates=JSON.parse(read('./fixtures/m095-source-writer-cutover-gates.json'));
const release=JSON.parse(read('./fixtures/m090-archive-security-release-gates.json'));

test('M-111 canonical lower teacher and subject validation now aligns with API',()=>{
  assert.equal(validateTeacherWrite({name:'Guru Satu',code:'Guru Satu'}).code,'guru-satu');
  assert.equal(validateSubjectWrite({name:'MP',code:'Mapel SMP'}).code,'mapel-smp');
  assert.throws(()=>validateTeacherWrite({name:'AB',code:'ok'}));
  assert.throws(()=>validateTeacherWrite({name:'X'.repeat(81),code:'ok'}));
  assert.throws(()=>validateSubjectWrite({name:'X'.repeat(101),code:'ok'}));
  assert.match(sql,/p_resource='teacher' and p_code !~ '\^\[a-z0-9\]/);
  assert.match(sql,/p_resource='teacher' and length\(btrim\(p_name\)\) not between 3 and 80/);
  assert.match(sql,/p_resource='subject' and length\(btrim\(p_name\)\) not between 2 and 100/);
  assert.doesNotMatch(sql,/p_resource='teacher' and p_code !~ '\^\[A-Z\]/);
});

test('M-111 casefold unique indexes reject historical collisions without data cleanup',()=>{
  for(const t of ['teacher','subject'])for(const col of ['code','name'])
    assert.ok(sql.includes('create unique index m111_'+t+'_'+col+
      '_ci_uq on public.'+t+'s(lower('+col+'))'));
  assert.match(sql,/M111_EXISTING_CASEFOLD_COLLISION/);
  assert.match(sql,/M111-LEGACY-TEACH/);
  assert.match(http,/M111_CASE_COLLISION_LEFT_EPOCH/);
  assert.match(http,/M111_AUDIT_ROLLBACK_LEFT_EPOCH/);
  assert.match(docs,/kolasi/);
});

test('M-111 SQL retains M-108 definer and M-109 order with no direct privileges',()=>{
  assert.match(sql,/M-111 DOCKER-ONLY/);
  assert.match(sql,/NEVER DEPLOY to school Supabase/);
  assert.match(sql,/create or replace function m108_master_private.m107_guarded_master_write/);
  assert.match(sql,/for share of t,s,g/);
  assert.match(sql,/update public.m082_master_epoch set revision=revision\+1/);
  assert.match(sql,/insert into public.m107_master_write_audits\(/);
  assert.match(sql,/M111_REQUIRES_M109_FINAL_SESSION/);
  assert.match(sql,/M111_DIRECT_DML_REOPENED/);
  assert.equal((sql.match(/^commit;$/gm)||[]).length,1);
  assert.ok(sql.trimEnd().endsWith("notify pgrst,'reload schema';"));
  const prior=runner.indexOf("Write-Host 'M-109 PASS:");
  const load=runner.indexOf('tests/fixtures/m111-master-canonical-db.sql',prior);
  const run=runner.indexOf('tests/m111-master-canonical-postgrest.test.mjs',load);
  assert.ok(prior>=0&&load>prior&&run>load);
  assert.equal((http.match(/^test\('/gm)||[]).length,4);
  assert.match(http,/M111_DISPOSABLE_INTERNAL_DOCKER_ONLY/);
});

test('M-111 leaves six admin routes unchanged and production release gates closed',()=>{
  for(const path of [
    '../server/api/admin/teachers.js','../server/api/admin/teachers/[id].js',
    '../server/api/admin/teachers/[id]/status.js',
    '../server/api/admin/subjects.js','../server/api/admin/subjects/[id].js',
    '../server/api/admin/subjects/[id]/status.js'
  ]){
    const route=read(path);
    assert.match(route,/requireAdminSession/);
    assert.doesNotMatch(route,/m108_guarded_master_write|m111_/);
  }
  assert.equal(gates.productionReady,false);
  assert.equal(gates.activateWriters,false);
  assert.ok(gates.surfaceGates.length===10&&gates.surfaceGates.every(x=>x.productionApproved===false));
  assert.equal(release.productionReady,false);
  assert.equal(Object.values(release.releaseGates).filter(x=>x===false).length,14);
  assert.match(docs,/Production tetap BLOCKED/);
  assert.match(docs,/122\/122/);
  assert.match(docs,/93\/93/);
  assert.ok(pkg.scripts['qa:offline'].includes('tests/m111-master-canonical-contract.test.mjs'));
});
