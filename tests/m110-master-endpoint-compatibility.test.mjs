// M-110: source-only compatibility audit: active master HTTP routes vs M-107/M-109 DB pilot.
// No API invocation, PostgREST, production credentials, or SQL deployment.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {validateTeacherWrite,AdminTeacherError} from '../server/api/_lib/adminTeachers.js';
import {validateSubjectWrite} from '../server/api/_lib/adminSubjects.js';
const read=p=>readFileSync(new URL(p,import.meta.url),'utf8');
const spec=JSON.parse(read('./fixtures/m110-master-endpoint-compatibility.json'));
const teacher=read('../server/api/_lib/adminTeachers.js');
const subject=read('../server/api/_lib/adminSubjects.js');
const pilot=read('./fixtures/m107-scoped-master-writer-cutover.sql');
const privateOwner=read('./fixtures/m108-private-owned-master-writer.sql');
const epochRole=read('./fixtures/m109-master-role-epoch-races.sql');
const core=read('../supabase/migrations/20260810000100_core_schema.sql');
const guards=read('../server/api/_lib/staffAcademicEndpointGuard.js');
const manifest=JSON.parse(read('./fixtures/m095-source-writer-cutover-gates.json'));
const release=JSON.parse(read('./fixtures/m090-archive-security-release-gates.json'));
const pkg=JSON.parse(read('../package.json'));
const docs=read('../docs/counselor-reports/m110-master-endpoint-compatibility.md');

test('M-110 live teacher slug normalization conflicts with uppercase DB proof',()=>{
  const normalized=validateTeacherWrite({name:'Guru Matematika',code:'Guru Matematika-01'});
  assert.equal(normalized.code,'guru-matematika-01');
  assert.match(normalized.code,/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
  assert.doesNotMatch(normalized.code,/^[A-Z][A-Z0-9-]+$/);
  assert.match(pilot,/p_resource='teacher' and p_code !~ '\^\[A-Z\]\[A-Z0-9-\]\+\$'/);
  assert.match(teacher,/const CODE_PATTERN = \/\^\[a-z0-9\]/);
  assert.throws(()=>validateTeacherWrite({name:'AB',code:'ok-code'}),
    e=>e instanceof AdminTeacherError&&e.code==='TEACHER_NAME_INVALID');
  assert.equal(validateTeacherWrite({name:'T'.repeat(80),code:'abc'}).name.length,80);
  assert.throws(()=>validateTeacherWrite({name:'T'.repeat(81),code:'abc'}),
    e=>e.code==='TEACHER_NAME_INVALID');
  assert.match(pilot,/length\(btrim\(p_name\)\) not between 2 and 100/);
  assert.deepEqual(spec.findings.slice(0,2).map(x=>x.id),
    ['teacher_code_case','teacher_name_range']);
});

test('M-110 subject normalization aligns superficially, but client duplicate lookup races DB',()=>{
  const value=validateSubjectWrite({name:'Matematika SMP',code:'Mata Pelajaran 2026'});
  assert.equal(value.code,'mata-pelajaran-2026');
  assert.match(value.code,/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
  assert.match(pilot,/p_resource='subject' and p_code !~ '\^\[a-z0-9\]/);
  for(const source of [teacher,subject]){
    assert.match(source,/toLocaleLowerCase\('id-ID'\)/);
    assert.match(source,/assertNoDuplicate\(value/);
    assert.match(source,/method: 'GET'/);
    assert.match(source,/method: 'POST'/);
    assert.match(source,/method: 'PATCH'/);
  }
  assert.match(core,/name text not null unique/);
  assert.match(core,/code text not null unique/);
  assert.doesNotMatch(core,/citext|unique index.*lower\(/i);
  assert.doesNotMatch(pilot,/unique index.*lower\(|create unique index.*lower\(/i);
  assert.ok(spec.findings.some(x=>x.id==='case_folded_duplicates'));
});

test('M-110 all six active write surfaces still lack atomic epoch, staff and audit wiring',()=>{
  assert.equal(spec.expectedRoutes.teacher.length,3);
  assert.equal(spec.expectedRoutes.subject.length,3);
  for(const [resource,code] of [['teacher',teacher],['subject',subject]]){
    const expected=spec.expectedRoutes[resource];
    const id=resource+'_shared_master';
    const entry=manifest.surfaceGates.find(x=>x.id===id);
    assert.ok(entry&&entry.productionApproved===false);
    assert.deepEqual(entry.existingRoutes,expected);
    for(const path of expected){
      const body=read('../'+path);
      assert.match(body,/requireAdminSession/);
      assert.match(body,/enforceRateLimit/);
      assert.doesNotMatch(body,/m108_guarded_master_write|m107_guarded_master_write/);
      assert.doesNotMatch(body,/staffSessionDigestFromRequest|m110_/);
    }
    assert.match(code,/supabaseRest\(/);
    assert.doesNotMatch(code,/m082_master_epoch|p_expected_epoch|p_request_id|m107_master_write_audits/);
  }
  assert.match(pilot,/update public.m082_master_epoch set revision=revision\+1/);
  assert.match(pilot,/insert into public.m107_master_write_audits\(/);
  assert.match(pilot,/for share of t,s,g/);
  assert.match(privateOwner,/owner to m108_master_owner/);
  assert.match(epochRole,/m047_auth_epoch/);
  assert.doesNotMatch(guards,/\/api\/admin\/(teachers|subjects)/);
});

test('M-110 existing response shape and caller identity differ from DB pilot',()=>{
  for(const src of [teacher,subject]){
    assert.match(src,/createdAt: row.created_at/);
    assert.match(src,/updatedAt: row.updated_at/);
    assert.match(src,/isActive: Boolean\(row.is_active\)/);
    assert.doesNotMatch(src,/masterEpoch|affectedStudents|actorId|sessionDigest/);
  }
  assert.match(pilot,/masterId',v_id,'actorId',v_actor/);
  assert.match(pilot,/affectedStudents',v_students/);
  assert.match(pilot,/affectedMonths',v_months/);
  assert.match(privateOwner,/public.m108_guarded_master_write/);
  assert.equal(spec.findings.length,8);
  assert.equal(new Set(spec.findings.map(x=>x.id)).size,8);
  assert.ok(spec.findings.every(x=>x.blocker&&x.current&&x.pilot));
  assert.ok(spec.requiredBeforeIntegration.length>=9);
  assert.match(docs,/guru-matematika-01/);
  assert.match(docs,/M-110 belum menyambungkan/);
});

test('M-110 remains strictly source-only and all school release gates are fail-closed',()=>{
  assert.equal(spec.milestone,'M-110');
  assert.equal(spec.status,'source_only_master_endpoint_compatibility_blocked');
  assert.equal(spec.environment,'offline_source_contract_only');
  assert.equal(spec.priorVerified.offlinePass,117);
  assert.equal(spec.priorVerified.httpDockerPass,93);
  for(const flag of ['activateProduction','migrateDatabase','modifyActiveRoutes'])
    assert.equal(spec[flag],false);
  assert.equal(manifest.productionReady,false);
  assert.equal(manifest.activateWriters,false);
  assert.equal(manifest.surfaceGates.length,10);
  assert.ok(manifest.surfaceGates.every(x=>x.productionApproved===false));
  assert.equal(release.productionReady,false);
  assert.equal(Object.values(release.releaseGates).filter(x=>x===false).length,14);
  assert.match(docs,/Production tetap BLOCKED/);
  assert.match(docs,/117\/117/);
  assert.match(docs,/93\/93/);
  assert.match(docs,/tidak ada migrasi/i);
  assert.ok(pkg.scripts['qa:offline']
    .includes('tests/m110-master-endpoint-compatibility.test.mjs'));
  const runner=read('../scripts/m077-local-postgrest-smoke.ps1');
  assert.doesNotMatch(runner,/m110-master-endpoint/);
});
