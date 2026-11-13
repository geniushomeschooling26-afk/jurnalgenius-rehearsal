// M-122 offline source isolation. Runtime database proof is the separate
// Docker-only tests/m122-atomic-bootstrap-postgrest.test.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=p=>readFileSync(new URL(p,import.meta.url),'utf8');

test('M-122 Docker phase is after M-108/M-109/M-113 negative controls',()=>{
  const runner=read('../scripts/m077-local-postgrest-smoke.ps1');
  const m108=runner.indexOf("Write-Host 'M-108 PASS:");
  const m109=runner.indexOf("Write-Host 'M-109 PASS:");
  const m113=runner.indexOf("Write-Host 'M-113 PASS:");
  const m122=runner.indexOf("  # M-122: run AFTER");
  assert.ok(m108>=0&&m109>m108&&m113>m109&&m122>m113);
  assert.ok(runner.indexOf('m121-atomic-master-bootstrap.sql',m122)>m122);
  assert.ok(runner.indexOf('m122-atomic-bootstrap-postgrest.sql',m122)>m122);
  assert.ok(runner.indexOf('tests/m122-atomic-bootstrap-postgrest.test.mjs',m122)>m122);
  assert.match(runner,/--internal \$network/);
  assert.match(runner,/M-077 cleanup: temporary containers and network removed/);
});

test('M-122 requires M-111 restored synthetic grant without a duplicate INSERT',()=>{
  const fixture=read('./fixtures/m122-atomic-bootstrap-postgrest.sql');
  assert.match(fixture,/DISPOSABLE DOCKER-ONLY/);
  assert.match(fixture,/NEVER DEPLOY/);
  const m111=read('./fixtures/m111-master-canonical-db.sql');
  assert.match(m111,/insert into public\.m107_master_global_grants/);
  assert.match(fixture,/M122_REQUIRES_M111_M113_COMPLETION/);
  assert.match(fixture,/M122_REQUIRES_M111_SUBJECT_GRANT_RESTORED/);
  assert.match(fixture,/M122_REQUIRES_M113_FRESH_SESSIONS/);
  const fresh=read('./fixtures/m113-master-row-transaction.sql');
  for(const digest of [
    '7d13815f57f907737de9f172898b34a2eecef87b1aa720a150a4f9bf358c2bf4',
    'fb44acbe435e324907a109beb0c5b9b44adf64a058de7200cb3b131b3d2ece9c',
  ]){
    assert.ok(fresh.includes(digest));
    assert.ok(fixture.includes(digest));
  }
  assert.doesNotMatch(fixture,/6c73d0a254e86f02ee6bdc83b773046dabbf01d30abd6784fb54a63f1f9aa74a/);
  assert.match(fixture,/resource='subject' and grant_kind='manage'/);
  assert.doesNotMatch(fixture,/insert into public\.m107_master_global_grants/);
  assert.match(fixture,/m122_test_hold_atomic_bootstrap/);
  assert.match(fixture,/v_result:=public\.m121_master_bootstrap_for_staff/);
  assert.match(fixture,/m122_test_revoke_fixed_session/);
  assert.match(fixture,/from public,anon,authenticated/);
  assert.match(fixture,/M122_PRIVATE_BOUNDARY_REGRESSED/);
});

test('M-122 PostgREST race test is internal-only and exercises two separate real lock paths',()=>{
  const http=read('./m122-atomic-bootstrap-postgrest.test.mjs');
  assert.match(http,/M122_DISPOSABLE_INTERNAL_DOCKER_ONLY/);
  assert.match(http,/http:\/\/m077-rest:3001/);
  assert.match(http,/process\.env\.SUPABASE_URL/);
  assert.match(http,/process\.env\.PGHOST/);
  assert.equal((http.match(/^test\('/gm)||[]).length,5);
  assert.match(http,/m109_staff_lock_active/);
  assert.match(http,/m108_master_grant_lock_active/);
  assert.match(http,/M122_SESSION_REVOKE_BYPASSED_FOR_SHARE/);
  assert.match(http,/M122_GRANT_REVOKE_BYPASSED_FOR_SHARE/);
  assert.match(http,/executePreviewStaffMasterBootstrap/);
  assert.match(http,/bootstrapDigest\(46\)/);
  assert.match(http,/bootstrapDigest\(47\)/);
  assert.doesNotMatch(http,/bootstrapDigest\(42\)|bootstrapDigest\(43\)/);
});

test('M-122 keeps atomic path opt-in, PDF/Excel untouched and all release gates blocked',()=>{
  const server=read('../server/api/_lib/staffMasterPreviewBootstrap.js');
  const sql=read('./fixtures/m121-atomic-master-bootstrap.sql');
  assert.match(server,/JG_STAFF_MASTER_BOOTSTRAP_MODE/);
  assert.match(server,/rpc\/m121_master_bootstrap_for_staff/);
  assert.match(sql,/m108_master_owner/);
  assert.match(sql,/for share of t,s,g_teacher,g_subject/);
  assert.match(sql,/where id=1 for share/);
  const writer=JSON.parse(read('./fixtures/m095-source-writer-cutover-gates.json'));
  const archive=JSON.parse(read('./fixtures/m090-archive-security-release-gates.json'));
  assert.equal(writer.productionReady,false);
  assert.equal(writer.activateWriters,false);
  assert.equal(writer.surfaceGates.filter(x=>x.productionApproved===false).length,10);
  assert.equal(archive.productionReady,false);
  assert.equal(Object.values(archive.releaseGates).filter(x=>x===false).length,14);
  assert.ok(JSON.parse(read('../package.json')).scripts['qa:offline']
    .includes('tests/m122-atomic-bootstrap-contract.test.mjs'));
  assert.match(read('../docs/counselor-reports/m122-atomic-bootstrap-postgrest.md'),
    /Production tetap BLOCKED/);
});
