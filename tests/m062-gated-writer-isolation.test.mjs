import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=url=>readFileSync(new URL(url,import.meta.url),'utf8');
const fixture=read('./fixtures/m062-gated-academic-writes.sql');
const smoke=read('./m062-gated-academic-smoke.sql');

test('M-062 wraps existing CAS profile and monthly attitudes RPC under the SAME gate',()=>{
  assert.match(fixture,/CI-ONLY/);
  assert.match(fixture,/NOT a school migration/);
  assert.match(fixture,/security invoker/i);
  const lock=fixture.indexOf('perform public.m059_take_student_gate');
  const profile=fixture.indexOf('public.admin_save_student_academic_profile(',lock);
  const attitudes=fixture.indexOf('public.admin_save_monthly_attitudes(',lock);
  assert.ok(lock>=0&&profile>lock&&attitudes>lock,
    'must acquire student gate before original CAS RPC calls');
  assert.match(fixture,/VERSION_CONFLICT|WRITE_REJECTED/);
  assert.match(fixture,/STUDENT_INACTIVE_OR_MISSING/);
  assert.match(fixture,/p_month<>date_trunc/);
  assert.match(fixture,/update public\.m059_student_write_gates/);
  assert.match(fixture,/grant execute on function public\.m062_save_academic_with_student_gate/);
  assert.match(smoke,/set local role service_role/);
  assert.match(smoke,/rollback;/i);
  assert.match(smoke,/M062_STALE_PROFILE_NOT_REJECTED/);
  assert.match(smoke,/M062_STALE_ATTITUDE_NOT_REJECTED/);
  assert.match(smoke,/M062_INACTIVE_STUDENT_WROTE/);
});

test('M-062 is not linked to active school endpoints, migrations or UI',()=>{
  const pattern=/m062_save_academic_with_student_gate/;
  for(const url of [
    '../server/api/_lib/adminAcademicData.js',
    '../server/api/admin/student-profiles/[id].js',
    '../server/api/admin/student-attitudes.js',
    '../server/api/_lib/studentReportDraftArchives.js',
  ])assert.doesNotMatch(read(url),pattern);
  assert.match(read('../server/api/_lib/studentMonthlyPreview.js'),
    /status=in\.\(submitted,verified\)/);
  // M-062 does not restore mandatory counselor verification.
  assert.doesNotMatch(read('../server/api/_lib/counselorParentDraftPolicy.js'),
    /status===['"]verified['"]\s*&&/);
});

test('M-062 PostgREST tests cover conflicts, scope, invalid data and anonymity',()=>{
  const s=read('./postgrest-m062-gated-academic.test.mjs');
  assert.match(s,/12 concurrent CAS profile saves/);
  assert.match(s,/monthly attitudes CAS/);
  assert.match(s,/does not delay student B/);
  assert.match(s,/anonymous execution/);
  assert.match(s,/VERSION_CONFLICT/);
  assert.match(s,/M062_EPHEMERAL_POSTGRES_ONLY/);
  assert.doesNotMatch(fixture,/security definer/i);
});
