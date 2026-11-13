// M-100 source-only safety contract for real-cookie-to-DB Docker pilot.
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {readFileSync} from 'node:fs';
const read=path=>readFileSync(new URL(path,import.meta.url),'utf8');
const sql=read('./fixtures/m100-cookie-to-private-db-bridge.sql');
const http=read('./m100-cookie-private-db-bridge-postgrest.test.mjs');
const runner=read('../scripts/m077-local-postgrest-smoke.ps1');
const bridge=read('../server/api/_lib/staffArchiveTransactionBridge.js');
const session=read('../server/api/_lib/staffIndividualSession.js');
const active=read('../server/api/admin/report-draft-archives.js');
const ownerSql=read('./fixtures/m099-private-owned-archive-pilot.sql');
const release=JSON.parse(read('./fixtures/m090-archive-security-release-gates.json'));
const writers=JSON.parse(read('./fixtures/m095-source-writer-cutover-gates.json'));

test('M-100 fixed test cookies use real M-047 server-prefixed digest and private-session resolver',()=>{
  assert.match(sql,/M-100 Docker-only/);
  assert.match(sql,/NEVER INSTALL in school\/staging\/Production Supabase/);
  assert.match(session,/jurnalgenius:staff-session:v1:/);
  for(const [code,expected] of [
    [33,'037e5c7de2c0f38deb8b2ff0c8c20a4bc64a14f24ef1daa1baae6a375c487241'],
    [34,'4e01cb4c1260062c25fbfc217de3d8371ae9fd728c33ab02a15439268a609880'],
  ]){
    const token=Buffer.alloc(32,code).toString('base64url');
    const hash=crypto.createHash('sha256')
      .update('jurnalgenius:staff-session:v1:'+token).digest('hex');
    assert.equal(hash,expected,'M100_COOKIE_SHA_MISMATCH_'+code);
    assert.ok(sql.includes("'jurnalgenius:staff-session:v1:"+token+"'"),
      'M100_SQL_COOKIE_SEED_MISMATCH_'+code);
    assert.ok(http.includes("'"+expected+"'"),
      'M100_HTTP_COOKIE_HASH_MISMATCH_'+code);
  }
  assert.match(sql,/set local role m099_pilot_owner;/);
  assert.match(sql,/create function m099_archive_pilot\.m100_resolve_session\(/);
  assert.match(sql,/create function public\.m100_pilot_resolve_session\(/);
  assert.match(sql,/security invoker/i);
  assert.match(sql,/M100_RESOLVER_OWNER_NOT_RESTRICTED/);
  assert.match(sql,/revoke all on function public\.m100_pilot_resolve_session\(text\)/);
  assert.match(sql,/grant execute on function public\.m100_pilot_resolve_session\(text\)\s+to service_role;/);
  assert.doesNotMatch(sql,/^[ \t]*LOCK[ \t]+TABLE\b/im);
});

test('M-100 runs actual dormant M-098 guard and M-099 private scoped DB with revocation between checks',()=>{
  assert.match(http,/import \{executeDormantStaffArchivePost\}/);
  assert.match(http,/from '\.\.\/server\/api\/_lib\/staffArchiveTransactionBridge\.js'/);
  assert.match(http,/makeStaffSessionCsrfToken,staffSessionDigestFromRequest/);
  assert.match(http,/rpc\('m100_pilot_resolve_session'/);
  assert.match(http,/rpc\('m099_pilot_archive'/);
  assert.match(http,/rpc\('m099_pilot_inspect'/);
  assert.match(http,/rpc\('m099_pilot_revoke'/);
  assert.match(http,/M100_DISPOSABLE_INTERNAL_DOCKER_ONLY/);
  assert.match(http,/M100_ANONYMOUS_PRIVATE_RESOLVER_ALLOWED/);
  assert.match(http,/M100_INVALID_CLIENT_REQUEST_ACCEPTED/);
  assert.match(http,/STAFF_SCOPE_DENIED/);
  assert.match(http,/m100-revoked-between-checks/);
  assert.match(http,/transactionalArchive:async params/);
  assert.equal((http.match(/^test\('/gm)||[]).length,4);
  assert.match(bridge,/enabled=false/);
  assert.match(bridge,/staffSessionDigestFromRequest\(req\)/);
  assert.match(bridge,/await authorizeIndividualAcademicRequest/);
  assert.match(ownerSql,/create schema m099_archive_pilot authorization m099_pilot_owner/);
  assert.doesNotMatch(active,/staffArchiveTransactionBridge|m100_pilot_archive|m099_pilot_archive/);
});

test('M-100 stays a copied-source Docker test and cannot change production release gates',()=>{
  const fixture='tests/fixtures/m100-cookie-to-private-db-bridge.sql';
  const httpPath='tests/m100-cookie-private-db-bridge-postgrest.test.mjs';
  assert.ok(runner.indexOf('M-099 PASS:')<runner.indexOf(fixture));
  assert.ok(runner.indexOf(fixture)<runner.indexOf(httpPath));
  assert.match(runner,/docker cp \(Join-Path \$root 'server\/api\/_lib'\)/);
  assert.match(runner,/docker cp \(Join-Path \$root 'package.json'\)/);
  assert.match(runner,/\$m100Archives\.Trim\(\) -ne '13'/);
  assert.match(runner,/docker network create --driver bridge --internal/);
  assert.match(runner,/docker rm -f \$containers\[\$i\]/);
  assert.match(runner,/docker network rm \$network/);
  assert.doesNotMatch(runner,/(?:--publish|--mount|--volume)\b/);
  assert.equal(release.productionReady,false);
  assert.ok(Object.values(release.releaseGates).every(v=>v===false));
  assert.equal(writers.productionReady,false);
  assert.equal(writers.surfaceGates.length,10);
  assert.ok(writers.surfaceGates.every(v=>v.productionApproved===false));
  const pkg=JSON.parse(read('../package.json'));
  assert.ok(pkg.scripts['qa:offline'].includes(
    'tests/m100-cookie-private-db-bridge-contract.test.mjs'));
  assert.match(read('../docs/counselor-reports/m100-cookie-private-db-bridge.md'),
    /belum diuji pada Docker/i);
});
