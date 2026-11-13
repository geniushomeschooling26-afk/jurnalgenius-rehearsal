# M-077: disposable PostgREST authorization checks, Docker network internal only.
#Requires -Version 5.1
Set-StrictMode -Version Latest
$ErrorActionPreference='Stop'
$root=(Resolve-Path (Join-Path $PSScriptRoot '..')).Path
function Check([string]$message){
  if($LASTEXITCODE -ne 0){throw "$message failed with exit code $LASTEXITCODE"}
}
$branch=& git -C $root branch --show-current
Check 'Read git branch'
if($branch -ne 'feat/counselor-report-foundation'){throw "Unexpected branch $branch"}
$changes=& git -C $root status --porcelain
Check 'Read working tree'
if($changes){throw 'Working tree is dirty, preserve changes before testing.'}
$sha=& git -C $root rev-parse HEAD
Check 'Read SHA'
Write-Host "M-077 commit: $sha"
$os=& docker info --format '{{.OSType}}'
Check 'Docker info'
if($os.Trim() -ne 'linux'){throw 'Docker Desktop Linux engine required'}
# M-078: a missing image is a normal first-run state, not an error.
# PowerShell 5.1 with ErrorActionPreference=Stop may throw on the stderr
# emitted by docker image inspect, before LASTEXITCODE can be evaluated.
# docker image ls --quiet returns empty output and exit code 0 instead.
foreach($img in @('postgres:16','postgrest/postgrest:v12.2.8','node:24-alpine')){
  $localImage = & docker image ls --quiet $img
  Check "List image $img"
  if(-not $localImage){
    Write-Host "Download test image: $img"
    & docker pull $img
    Check "Download $img"
  }
}
$tag=[guid]::NewGuid().ToString('N').Substring(0,10)
$network='jurnalgenius-m077-'+$tag
$pg='jg-m077-pg-'+$tag
$rest='jg-m077-rest-'+$tag
$node='jg-m077-node-'+$tag
$password='local-test-'+[guid]::NewGuid().ToString('N')
$secret='m077-local-only-'+[guid]::NewGuid().ToString('N')
$created=$false
$containers=New-Object System.Collections.ArrayList
$sqlFiles=@(
'supabase/migrations/20260810000100_core_schema.sql'
'supabase/migrations/20260810000400_local_hardening.sql'
'supabase/migrations/20261022000100_counselor_report_foundation.sql'
'supabase/migrations/20261022000200_counselor_write_rpc.sql'
'supabase/migrations/20261022000300_admin_counselor_review.sql'
'supabase/migrations/20261022000400_academic_data_and_attitudes.sql'
'supabase/migrations/20261022000500_student_draft_report_archives.sql'
'supabase/migrations/20261022000600_draft_archive_integrity.sql'
'supabase/migrations/20261023000100_trigger_function_execute_hardening.sql'
'tests/fixtures/m058-multisource-atomic-snapshot.sql'
'tests/postgrest-academic-fixture.sql'
'tests/fixtures/m079-http-concurrency.sql'
'tests/fixtures/m059-student-write-gates.sql'
'tests/fixtures/m080-scoped-gate-http.sql'
'tests/fixtures/m082-scoped-epoch-locks.sql'
'tests/fixtures/m083-transaction-rollback.sql'
'tests/fixtures/m084-server-digest-proof.sql'
'tests/fixtures/m085-canonical-transport-proof.sql'
'tests/fixtures/m086-db-generated-archive-hash.sql'
'tests/fixtures/m088-preview-metadata-contract.sql'
)
try{
  & docker network create --driver bridge --internal $network
  Check 'Create internal test network'
  $created=$true

  & docker run -d --rm --network $network --network-alias m077-pg --name $pg --env "POSTGRES_PASSWORD=$password" postgres:16
  Check 'Create PostgreSQL'
  [void]$containers.Add($pg)
  $ready=$false
  for($i=0;$i -lt 90;$i++){
    $pidOne=& docker exec $pg cat /proc/1/comm 2>$null
    if($LASTEXITCODE -eq 0 -and $pidOne -and $pidOne.Trim() -eq 'postgres'){
      $probe=& docker exec $pg psql -X -v ON_ERROR_STOP=1 -U postgres -d postgres -t -A -c 'SELECT 1' 2>$null
      if($LASTEXITCODE -eq 0 -and $probe -and $probe.Trim() -eq '1'){$ready=$true;break}
    }
    Start-Sleep -Milliseconds 500
  }
  if(-not $ready){
    & docker logs $pg
    throw 'PostgreSQL main process not SQL ready'
  }
  & docker exec $pg psql -X -v ON_ERROR_STOP=1 -U postgres -d postgres -c 'CREATE SCHEMA IF NOT EXISTS extensions'
  Check 'Create schema'
  foreach($role in @('anon','authenticated','service_role')){
    & docker exec $pg psql -X -v ON_ERROR_STOP=1 -U postgres -d postgres -c "CREATE ROLE $role"
    Check "Create role $role"
  }
  & docker exec $pg psql -X -v ON_ERROR_STOP=1 -U postgres -d postgres -c 'ALTER ROLE service_role BYPASSRLS'
  Check 'Configure isolated service role'

  foreach($relative in $sqlFiles){
    $source=Join-Path $root ($relative.Replace('/',[IO.Path]::DirectorySeparatorChar))
    if(-not(Test-Path -LiteralPath $source -PathType Leaf)){throw "Missing file $relative"}
    $target='/tmp/'+(Split-Path $relative -Leaf)
    Write-Host "M-077 SQL: $relative"
    & docker cp $source ('{0}:{1}' -f $pg,$target)
    Check "Copy $relative"
    & docker exec $pg psql -X -v ON_ERROR_STOP=1 -U postgres -d postgres -f $target
    Check "Execute $relative"
  }

  & docker run -d --rm --network $network --network-alias m077-rest --name $rest --env "PGRST_DB_URI=postgres://postgres:$password@m077-pg:5432/postgres" --env PGRST_DB_SCHEMAS=public --env PGRST_DB_ANON_ROLE=anon --env "PGRST_JWT_SECRET=$secret" --env PGRST_SERVER_PORT=3001 postgrest/postgrest:v12.2.8
  Check 'Start PostgREST'
  [void]$containers.Add($rest)
  & docker run -d --rm --network $network --name $node --env JG_M077_TEST_BASE=http://m077-rest:3001 --env "JG_M077_JWT_SECRET=$secret" --entrypoint /bin/sh node:24-alpine -c 'sleep 600'
  Check 'Start test client'
  [void]$containers.Add($node)
  & docker cp (Join-Path $root 'tests/m077-internal-postgrest-http.test.mjs') ('{0}:/tmp/m077-internal-postgrest-http.test.mjs' -f $node)
  Check 'Copy HTTP test'
  & docker exec $node node --test /tmp/m077-internal-postgrest-http.test.mjs
  Check 'Execute HTTP test'
  $count=& docker exec $pg psql -X -v ON_ERROR_STOP=1 -U postgres -d postgres -t -A -c 'SELECT count(*) FROM public.student_report_draft_archives'
  Check 'Check archive count'
  if($count.Trim() -ne '0'){throw "Unexpected archive rows: $count"}
  Write-Host 'M-077 PASS: isolated PostgREST HTTP permissions, counselor submitted, RPC guard.' -ForegroundColor Green

  # M-079 is separate from the M-077 test suite to keep failures attributable.
  & docker cp (Join-Path $root 'tests/m079-postgrest-concurrency.test.mjs') ('{0}:/tmp/m079-postgrest-concurrency.test.mjs' -f $node)
  Check 'Copy M-079 HTTP concurrency test'
  & docker exec $node node --test /tmp/m079-postgrest-concurrency.test.mjs
  Check 'Execute M-079 HTTP concurrency test'
  $finalArchiveCount=& docker exec $pg psql -X -v ON_ERROR_STOP=1 -U postgres -d postgres -t -A -c 'SELECT count(*) FROM public.student_report_draft_archives'
  Check 'Verify M-079 persisted synthetic archive count'
  if($finalArchiveCount.Trim() -ne '1'){throw "Expected one M-079 synthetic archive, found $finalArchiveCount"}
  Write-Host 'M-079 PASS: parallel archive reuse, phantom writer blocking, stale snapshot rejection.' -ForegroundColor Green

  # M-080 checks cooperative per-student concurrency and documents direct-write bypass.
  & docker cp (Join-Path $root 'tests/m080-scoped-gate-postgrest.test.mjs') ('{0}:/tmp/m080-scoped-gate-postgrest.test.mjs' -f $node)
  Check 'Copy M-080 scoped gate test'
  & docker exec $node node --test /tmp/m080-scoped-gate-postgrest.test.mjs
  Check 'Execute M-080 scoped gate test'
  $endArchiveCount=& docker exec $pg psql -X -v ON_ERROR_STOP=1 -U postgres -d postgres -t -A -c 'SELECT count(*) FROM public.student_report_draft_archives'
  Check 'Verify M-080 archive count'
  if($endArchiveCount.Trim() -ne '1'){throw "Expected one original M-079 archive, found $endArchiveCount"}
  Write-Host 'M-080 PASS: per-student cooperative isolation and direct-writer bypass demonstrated.' -ForegroundColor Green

  # M-082 is a separate local-only proof of a scoped master epoch + student gate.
  # It does NOT save archives or activate a production writer protocol.
  & docker cp (Join-Path $root 'tests/m082-epoch-student-lock-postgrest.test.mjs') ('{0}:/tmp/m082-epoch-student-lock-postgrest.test.mjs' -f $node)
  Check 'Copy M-082 scoped epoch test'
  & docker exec $node node --test /tmp/m082-epoch-student-lock-postgrest.test.mjs
  Check 'Execute M-082 scoped epoch test'
  $m082Archives=& docker exec $pg psql -X -v ON_ERROR_STOP=1 -U postgres -d postgres -t -A -c 'SELECT count(*) FROM public.student_report_draft_archives'
  Check 'Verify M-082 did not persist additional archives'
  if($m082Archives.Trim() -ne '1'){throw "Expected original one synthetic M-079 archive, found $m082Archives"}
  Write-Host 'M-082 PASS: scoped epoch/gate coordination and direct master-writer bypass demonstrated.' -ForegroundColor Green

  # M-083 tests PostgreSQL atomic rollback on injected failures, not live API writes.
  & docker cp (Join-Path $root 'tests/m083-rollback-postgrest.test.mjs') ('{0}:/tmp/m083-rollback-postgrest.test.mjs' -f $node)
  Check 'Copy M-083 rollback test'
  & docker exec $node node --test /tmp/m083-rollback-postgrest.test.mjs
  Check 'Execute M-083 rollback test'
  $m083Archives=& docker exec $pg psql -X -v ON_ERROR_STOP=1 -U postgres -d postgres -t -A -c 'SELECT count(*) FROM public.student_report_draft_archives'
  Check 'Verify M-083 did not persist additional archives'
  if($m083Archives.Trim() -ne '1'){throw "Expected original one synthetic M-079 archive, found $m083Archives"}
  Write-Host 'M-083 PASS: failed transactions rolled back student, gate, audit and master epoch.' -ForegroundColor Green

  # M-084 proves database-computed checksum provenance, not Node canonical parity.
  & docker cp (Join-Path $root 'tests/m084-server-digest-postgrest.test.mjs') ('{0}:/tmp/m084-server-digest-postgrest.test.mjs' -f $node)
  Check 'Copy M-084 server digest test'
  & docker exec $node node --test /tmp/m084-server-digest-postgrest.test.mjs
  Check 'Execute M-084 server digest test'
  $m084Archives=& docker exec $pg psql -X -v ON_ERROR_STOP=1 -U postgres -d postgres -t -A -c 'SELECT count(*) FROM public.student_report_draft_archives'
  Check 'Verify M-084 did not persist additional archives'
  if($m084Archives.Trim() -ne '1'){throw "Expected original one synthetic M-079 archive, found $m084Archives"}
  Write-Host 'M-084 PASS: PostgreSQL-computed digest rejects tampered caller hash; no archive changes.' -ForegroundColor Green

  # M-085 compares the application canonical digest with database serialization.
  # The helper is frozen and checked for drift by offline QA.
  & docker cp (Join-Path $root 'tests/helpers/m085-js-canonical-reference.mjs') ('{0}:/tmp/m085-js-canonical-reference.mjs' -f $node)
  Check 'Copy M-085 Node canonical reference'
  & docker cp (Join-Path $root 'tests/m085-cross-runtime-digest-postgrest.test.mjs') ('{0}:/tmp/m085-cross-runtime-digest-postgrest.test.mjs' -f $node)
  Check 'Copy M-085 cross-runtime digest test'
  & docker exec $node node --test /tmp/m085-cross-runtime-digest-postgrest.test.mjs
  Check 'Execute M-085 cross-runtime digest test'
  $m085Archives=& docker exec $pg psql -X -v ON_ERROR_STOP=1 -U postgres -d postgres -t -A -c 'SELECT count(*) FROM public.student_report_draft_archives'
  Check 'Verify M-085 did not persist additional archives'
  if($m085Archives.Trim() -ne '1'){throw "Expected one synthetic M-079 archive, found $m085Archives"}
  Write-Host 'M-085 PASS: Node/PostgreSQL serialization gap and noncanonical transport bypass verified.' -ForegroundColor Green

  # M-086 tests a DB-generated hash archive wrapper plus legacy direct-call bypass.
  & docker cp (Join-Path $root 'tests/m086-db-generated-archive-postgrest.test.mjs') ('{0}:/tmp/m086-db-generated-archive-postgrest.test.mjs' -f $node)
  Check 'Copy M-086 database-origin hash archive test'
  & docker exec $node node --test /tmp/m086-db-generated-archive-postgrest.test.mjs
  Check 'Execute M-086 archive hash test'
  $m086Archives=& docker exec $pg psql -X -v ON_ERROR_STOP=1 -U postgres -d postgres -t -A -c 'SELECT count(*) FROM public.student_report_draft_archives'
  Check 'Verify M-086 synthetic archive count'
  # M-079 original February + M-086 good April + deliberately unsafe April
  # legacy direct RPC call with a forged hash: three synthetic rows total.
  if($m086Archives.Trim() -ne '3'){throw "M-086 expected three synthetic archives (one legacy bypass), found $m086Archives"}
  Write-Host 'M-086 PASS: DB-generated archive digest and legacy raw-RPC bypass demonstrated.' -ForegroundColor Green

  # M-087: a database-generated SHA-256 does not make caller-supplied warnings
  # or missing metadata authoritative. Negative control only, no school data.
  & docker cp (Join-Path $root 'tests/m087-snapshot-metadata-provenance-postgrest.test.mjs') ('{0}:/tmp/m087-snapshot-metadata-provenance-postgrest.test.mjs' -f $node)
  Check 'Copy M-087 metadata provenance test'
  & docker exec $node node --test /tmp/m087-snapshot-metadata-provenance-postgrest.test.mjs
  Check 'Execute M-087 metadata provenance test'
  $m087Archives=& docker exec $pg psql -X -v ON_ERROR_STOP=1 -U postgres -d postgres -t -A -c 'SELECT count(*) FROM public.student_report_draft_archives'
  Check 'Verify M-087 synthetic archive count'
  # One original Feb (M-079), three April (M-086 trusted, M-086 forged,
  # M-087 metadata-only change) = four synthetic rows, all disposable.
  if($m087Archives.Trim() -ne '4'){throw "M-087 expected four synthetic archives including metadata bypass, found $m087Archives"}
  Write-Host 'M-087 PASS: DB-hashed archive still accepts invented metadata; source tamper rejected.' -ForegroundColor Green

  # M-088: validate preview metadata policy from source-backed DTO fields.
  # The underlying M-086/M-058 raw RPC remains reachable: a negative control.
  & docker cp (Join-Path $root 'tests/m088-preview-metadata-contract-postgrest.test.mjs') ('{0}:/tmp/m088-preview-metadata-contract-postgrest.test.mjs' -f $node)
  Check 'Copy M-088 preview metadata test'
  & docker exec $node node --test /tmp/m088-preview-metadata-contract-postgrest.test.mjs
  Check 'Execute M-088 preview metadata test'
  $m088Archives=& docker exec $pg psql -X -v ON_ERROR_STOP=1 -U postgres -d postgres -t -A -c 'SELECT count(*) FROM public.student_report_draft_archives'
  Check 'Verify M-088 synthetic archive count'
  # Feb M-079 (1) + Apr M-086/087 (3) + May guarded & raw bypass (2).
  if($m088Archives.Trim() -ne '6'){throw "M-088 expected six synthetic archives including legacy bypasses, found $m088Archives"}
  Write-Host 'M-088 PASS: preview metadata guard rejects invented notes, raw DB-hash RPC still bypasses.' -ForegroundColor Green

  # M-089 changes test grants AFTER every older suite has completed. Loading
  # this fixture at startup would invalidate M-077 and prior negative controls.
  & docker cp (Join-Path $root 'tests/fixtures/m089-restricted-archive-entrypoint.sql') ('{0}:/tmp/m089-restricted-archive-entrypoint.sql' -f $pg)
  Check 'Copy M-089 late-stage privilege fixture'
  & docker exec $pg psql -X -v ON_ERROR_STOP=1 -U postgres -d postgres -f /tmp/m089-restricted-archive-entrypoint.sql
  Check 'Install M-089 privilege restrictions into disposable PostgreSQL'
  & docker cp (Join-Path $root 'tests/m089-restricted-archive-permissions-postgrest.test.mjs') ('{0}:/tmp/m089-restricted-archive-permissions-postgrest.test.mjs' -f $node)
  Check 'Copy M-089 restricted archive HTTP tests'
  & docker exec $node node --test /tmp/m089-restricted-archive-permissions-postgrest.test.mjs
  Check 'Execute M-089 restricted archive HTTP tests'
  $m089Archives=& docker exec $pg psql -X -v ON_ERROR_STOP=1 -U postgres -d postgres -t -A -c 'SELECT count(*) FROM public.student_report_draft_archives'
  Check 'Verify M-089 synthetic archive count'
  # Feb 1, April 3, May 2, June 1: seven synthetic archives, no direct write.
  if($m089Archives.Trim() -ne '7'){throw "M-089 expected seven synthetic archives including June guarded write, found $m089Archives"}
  Write-Host 'M-089 PASS: raw RPCs and direct INSERT denied; test-only guarded archive remains available.' -ForegroundColor Green

  # M-092 brings existing CI-only individual staff identity/session/scope
  # fixtures into this disposable DB AFTER all earlier suites. These grants
  # never touch school Supabase or production routes.
  foreach($relative in @(
    'tests/fixtures/m042-staff-audit-prototype.sql'
    'tests/fixtures/m047-staff-sessions.sql'
    'tests/fixtures/m049-scoped-object-atomic-audit.sql'
    'tests/fixtures/m092-staff-scoped-archive-audit.sql'
  )){
    $source=Join-Path $root ($relative.Replace('/',[IO.Path]::DirectorySeparatorChar))
    if(-not(Test-Path -LiteralPath $source -PathType Leaf)){throw "Missing M-092 file $relative"}
    $target='/tmp/'+(Split-Path $relative -Leaf)
    & docker cp $source ('{0}:{1}' -f $pg,$target)
    Check "Copy M-092 prerequisite $relative"
    & docker exec $pg psql -X -v ON_ERROR_STOP=1 -U postgres -d postgres -f $target
    Check "Apply M-092 prerequisite $relative"
  }
  & docker cp (Join-Path $root 'tests/m092-staff-scoped-archive-postgrest.test.mjs') ('{0}:/tmp/m092-staff-scoped-archive-postgrest.test.mjs' -f $node)
  Check 'Copy M-092 staff scoped archive HTTP test'
  & docker exec $node node --test /tmp/m092-staff-scoped-archive-postgrest.test.mjs
  Check 'Execute M-092 staff scoped archive HTTP test'
  $m092Archives=& docker exec $pg psql -X -v ON_ERROR_STOP=1 -U postgres -d postgres -t -A -c 'SELECT count(*) FROM public.student_report_draft_archives'
  Check 'Verify M-092 synthetic archive count'
  # Seven prior archives + two seeded M-049 August archives (A, B)
  # + one M-092 July archive = ten. October stale source is rejected;
  # December reaches audit collision and MUST rollback its new archive.
  if($m092Archives.Trim() -ne '10'){throw "M-092 expected ten synthetic archives after December audit rollback, found $m092Archives"}
  Write-Host 'M-092 PASS: scoped staff archived July, denied other actors, rolled back failed December audit.' -ForegroundColor Green

  # M-093 runs only AFTER M-092: it revokes a synthetic session and removes
  # a synthetic student grant, and would otherwise affect M-092 test coverage.
  & docker cp (Join-Path $root 'tests/fixtures/m093-concurrent-staff-revocation.sql') ('{0}:/tmp/m093-concurrent-staff-revocation.sql' -f $pg)
  Check 'Copy M-093 concurrency SQL fixture'
  & docker exec $pg psql -X -v ON_ERROR_STOP=1 -U postgres -d postgres -f /tmp/m093-concurrent-staff-revocation.sql
  Check 'Install M-093 concurrency fixture in disposable PostgreSQL'
  & docker cp (Join-Path $root 'tests/m093-concurrent-staff-revocation-postgrest.test.mjs') ('{0}:/tmp/m093-concurrent-staff-revocation-postgrest.test.mjs' -f $node)
  Check 'Copy M-093 concurrent staff revocation HTTP tests'
  & docker exec $node node --test /tmp/m093-concurrent-staff-revocation-postgrest.test.mjs
  Check 'Execute M-093 concurrent staff revocation HTTP tests'
  $m093Archives=& docker exec $pg psql -X -v ON_ERROR_STOP=1 -U postgres -d postgres -t -A -c 'SELECT count(*) FROM public.student_report_draft_archives'
  Check 'Verify M-093 synthetic archive count'
  # Prior ten + two authorized requests which begin BEFORE revocation
  # (January and March). Requests after revocation must not insert anything.
  if($m093Archives.Trim() -ne '12'){throw "M-093 expected twelve synthetic archives after concurrent revocations, found $m093Archives"}
  Write-Host 'M-093 PASS: in-flight archive retains locked staff scope; session and scope revocations block then deny later writes.' -ForegroundColor Green

  # M-094 restores only the fake admin A scope deleted by M-093, issues a
  # fresh fake session, and then flips the staff role and auth epoch.
  # Run only AFTER M-093 and never against a school database.
  & docker cp (Join-Path $root 'tests/fixtures/m094-staff-role-epoch-race.sql') ('{0}:/tmp/m094-staff-role-epoch-race.sql' -f $pg)
  Check 'Copy M-094 synthetic role epoch fixture'
  & docker exec $pg psql -X -v ON_ERROR_STOP=1 -U postgres -d postgres -f /tmp/m094-staff-role-epoch-race.sql
  Check 'Apply M-094 role epoch fixture to disposable PostgreSQL'
  & docker cp (Join-Path $root 'tests/m094-role-epoch-revocation-postgrest.test.mjs') ('{0}:/tmp/m094-role-epoch-revocation-postgrest.test.mjs' -f $node)
  Check 'Copy M-094 role epoch race HTTP tests'
  & docker exec $node node --test /tmp/m094-role-epoch-revocation-postgrest.test.mjs
  Check 'Execute M-094 role epoch race HTTP tests'
  $m094Archives=& docker exec $pg psql -X -v ON_ERROR_STOP=1 -U postgres -d postgres -t -A -c 'SELECT count(*) FROM public.student_report_draft_archives'
  Check 'Verify M-094 synthetic archive count'
  # M-093 leaves twelve; M-094 adds only February 2027.
  # September stale counselor is rejected; December audit conflict rolls
  # back its archive. Later revoked-session writes must not persist.
  if($m094Archives.Trim() -ne '13'){throw "M-094 expected thirteen synthetic archives after failed audit and role revocation, found $m094Archives"}
  Write-Host 'M-094 PASS: role downgrade waits; epoch prevents session resurrection; failed audit rollback precedes revocation.' -ForegroundColor Green

  # M-096 changes service_role UPDATE privilege on synthetic students.
  # Install ONLY AFTER all earlier tests that intentionally demonstrate the
  # direct PATCH bypass (M-080) or depend on legacy direct student writes.
  & docker cp (Join-Path $root 'tests/fixtures/m096-student-writer-privilege-cutover.sql') ('{0}:/tmp/m096-student-writer-privilege-cutover.sql' -f $pg)
  Check 'Copy M-096 isolated student privilege cutover fixture'
  & docker exec $pg psql -X -v ON_ERROR_STOP=1 -U postgres -d postgres -f /tmp/m096-student-writer-privilege-cutover.sql
  Check 'Apply M-096 test-only direct student UPDATE revoke'
  & docker cp (Join-Path $root 'tests/m096-student-writer-privileges-postgrest.test.mjs') ('{0}:/tmp/m096-student-writer-privileges-postgrest.test.mjs' -f $node)
  Check 'Copy M-096 student privilege HTTP tests'
  & docker exec $node node --test /tmp/m096-student-writer-privileges-postgrest.test.mjs
  Check 'Execute M-096 student privilege HTTP tests'
  $m096Archives=& docker exec $pg psql -X -v ON_ERROR_STOP=1 -U postgres -d postgres -t -A -c 'SELECT count(*) FROM public.student_report_draft_archives'
  Check 'Verify M-096 student writer did not add archives'
  if($m096Archives.Trim() -ne '13'){throw "M-096 expected thirteen unchanged synthetic archives, found $m096Archives"}
  Write-Host 'M-096 PASS: direct student PATCH denied; scoped gated rename audited; duplicate audit rolls back source and gate.' -ForegroundColor Green

  # M-097 is last: after M-096 has demonstrated an authorized UPDATE,
  # close service_role's direct INSERT and DELETE on fake students only.
  # The test-only SECURITY DEFINER writer must still update and audit.
  & docker cp (Join-Path $root 'tests/fixtures/m097-student-full-dml-privilege-cutover.sql') ('{0}:/tmp/m097-student-full-dml-privilege-cutover.sql' -f $pg)
  Check 'Copy M-097 isolated student direct DML fixture'
  & docker exec $pg psql -X -v ON_ERROR_STOP=1 -U postgres -d postgres -f /tmp/m097-student-full-dml-privilege-cutover.sql
  Check 'Apply M-097 Docker-only direct student INSERT/DELETE revocation'
  & docker cp (Join-Path $root 'tests/m097-student-full-dml-postgrest.test.mjs') ('{0}:/tmp/m097-student-full-dml-postgrest.test.mjs' -f $node)
  Check 'Copy M-097 student direct DML HTTP tests'
  & docker exec $node node --test /tmp/m097-student-full-dml-postgrest.test.mjs
  Check 'Execute M-097 direct student DML HTTP tests'
  $m097Archives=& docker exec $pg psql -X -v ON_ERROR_STOP=1 -U postgres -d postgres -t -A -c 'SELECT count(*) FROM public.student_report_draft_archives'
  Check 'Verify M-097 student privilege cutover did not add archives'
  if($m097Archives.Trim() -ne '13'){throw "M-097 expected thirteen unchanged synthetic archives, found $m097Archives"}
  Write-Host 'M-097 PASS: direct student INSERT, UPDATE and DELETE denied; guarded writer and rollback still work.' -ForegroundColor Green

  # M-099: final separate, private-schema archive PILOT owned by a NOLOGIN,
  # NOSUPERUSER, NOBYPASSRLS database role. Never touch school tables.
  & docker cp (Join-Path $root 'tests/fixtures/m099-private-owned-archive-pilot.sql') ('{0}:/tmp/m099-private-owned-archive-pilot.sql' -f $pg)
  Check 'Copy M-099 non-superuser archive pilot fixture'
  & docker exec $pg psql -X -v ON_ERROR_STOP=1 -U postgres -d postgres -f /tmp/m099-private-owned-archive-pilot.sql
  Check 'Install M-099 private archive pilot in disposable Docker'
  & docker cp (Join-Path $root 'tests/m099-private-owned-archive-postgrest.test.mjs') ('{0}:/tmp/m099-private-owned-archive-postgrest.test.mjs' -f $node)
  Check 'Copy M-099 private owner HTTP tests'
  & docker exec $node node --test /tmp/m099-private-owned-archive-postgrest.test.mjs
  Check 'Execute M-099 private owner archive HTTP tests'
  $m099Archives=& docker exec $pg psql -X -v ON_ERROR_STOP=1 -U postgres -d postgres -t -A -c 'SELECT count(*) FROM public.student_report_draft_archives'
  Check 'Verify M-099 private pilot never inserted into school report draft table'
  if($m099Archives.Trim() -ne '13'){throw "M-099 expected thirteen unchanged synthetic public archives, found $m099Archives"}
  Write-Host 'M-099 PASS: private non-superuser owner, DB-derived minimal snapshot, actor audit and rollback.' -ForegroundColor Green

  # M-100: run M-098's REAL (still unmounted) cookie+CSRF code against the
  # restricted private M-099 PostgREST transaction in disposable Docker.
  # Never connect to actual school Supabase or mount any route.
  & docker cp (Join-Path $root 'tests/fixtures/m100-cookie-to-private-db-bridge.sql') ('{0}:/tmp/m100-cookie-to-private-db-bridge.sql' -f $pg)
  Check 'Copy M-100 test-only cookie digest and private resolver'
  & docker exec $pg psql -X -v ON_ERROR_STOP=1 -U postgres -d postgres -f /tmp/m100-cookie-to-private-db-bridge.sql
  Check 'Install M-100 private synthetic staff resolver'
  & docker exec $node mkdir -p /tmp/m100/server/api /tmp/m100/tests
  Check 'Prepare private M-100 Node module sandbox'
  & docker cp (Join-Path $root 'package.json') ('{0}:/tmp/m100/package.json' -f $node)
  Check 'Copy M-100 Node ES module configuration'
  & docker cp (Join-Path $root 'server/api/_lib') ('{0}:/tmp/m100/server/api/_lib' -f $node)
  Check 'Copy M-098 dormant server modules to Docker sandbox'
  & docker cp (Join-Path $root 'tests/m100-cookie-private-db-bridge-postgrest.test.mjs') ('{0}:/tmp/m100/tests/m100-cookie-private-db-bridge-postgrest.test.mjs' -f $node)
  Check 'Copy M-100 real cookie-to-database integration HTTP tests'
  & docker exec $node node --test /tmp/m100/tests/m100-cookie-private-db-bridge-postgrest.test.mjs
  Check 'Execute M-100 dormant bridge to private DB integration tests'
  $m100Archives=& docker exec $pg psql -X -v ON_ERROR_STOP=1 -U postgres -d postgres -t -A -c 'SELECT count(*) FROM public.student_report_draft_archives'
  Check 'Verify M-100 did not touch public school-style archives'
  if($m100Archives.Trim() -ne '13'){throw "M-100 expected thirteen unchanged synthetic public archives, found $m100Archives"}
  Write-Host 'M-100 PASS: real cookie and CSRF guard invoke private DB-owned archive; revoked session is denied inside transaction.' -ForegroundColor Green

  & docker cp (Join-Path $root 'tests/fixtures/m101-scoped-academic-writer-cutover.sql') ('{0}:/tmp/m101-scoped-academic-writer-cutover.sql' -f $pg)
  Check 'Copy M-101 SQL'
  & docker exec $pg psql -X -v ON_ERROR_STOP=1 -U postgres -d postgres -f /tmp/m101-scoped-academic-writer-cutover.sql
  Check 'Install M-101 SQL'
  & docker cp (Join-Path $root 'tests/m101-scoped-academic-writer-postgrest.test.mjs') ('{0}:/tmp/m101-scoped-academic-writer-postgrest.test.mjs' -f $node)
  Check 'Copy M-101 HTTP tests'
  & docker exec $node node --test /tmp/m101-scoped-academic-writer-postgrest.test.mjs
  Check 'Execute M-101 HTTP tests'
  $m101Archives=& docker exec $pg psql -X -v ON_ERROR_STOP=1 -U postgres -d postgres -t -A -c 'SELECT count(*) FROM public.student_report_draft_archives'
  Check 'Verify M-101 changed no synthetic report archives'
  if($m101Archives.Trim() -ne '13'){throw "M-101 expected thirteen unchanged synthetic archives, found $m101Archives"}
  Write-Host 'M-101 PASS: profile and attitudes scoped writes, CAS and audit.' -ForegroundColor Green

  # M-103: legacy journal RPCs are installed ONLY after every M-101 HTTP test.
  # This phase deliberately proves baseline bypasses before any secure cutover.
  # Never install these SQL files in real school Supabase via this runner.
  foreach($relative in @(
    'supabase/migrations/20260810000200_create_journal_rpc.sql',
    'supabase/migrations/20260810000300_update_journal_rpc.sql'
  )){
    $source=Join-Path $root ($relative.Replace('/',[IO.Path]::DirectorySeparatorChar))
    if(-not(Test-Path -LiteralPath $source -PathType Leaf)){throw "M-103 missing journal migration $relative"}
    $target='/tmp/'+(Split-Path $relative -Leaf)
    & docker cp $source ('{0}:{1}' -f $pg,$target)
    Check "M-103 copy $relative"
    & docker exec $pg psql -X -v ON_ERROR_STOP=1 -U postgres -d postgres -f $target
    Check "M-103 install legacy journal RPC $relative"
  }
  & docker exec $pg psql -X -v ON_ERROR_STOP=1 -U postgres -d postgres -c "NOTIFY pgrst, 'reload schema';"
  Check 'M-103 refresh PostgREST journal RPC schema'
  & docker cp (Join-Path $root 'tests/m103-journal-legacy-postgrest.test.mjs') ('{0}:/tmp/m103-journal-legacy-postgrest.test.mjs' -f $node)
  Check 'M-103 copy legacy journal HTTP tests'
  & docker exec $node node --test /tmp/m103-journal-legacy-postgrest.test.mjs
  Check 'M-103 execute legacy journal HTTP tests'
  $m103Archives=& docker exec $pg psql -X -v ON_ERROR_STOP=1 -U postgres -d postgres -t -A -c 'SELECT count(*) FROM public.student_report_draft_archives'
  Check 'M-103 verify original synthetic archives are unchanged'
  if($m103Archives.Trim() -ne '13'){throw "M-103 expected thirteen unchanged synthetic archives, found $m103Archives"}
  Write-Host 'M-103 PASS: legacy journal RPC and direct membership bypass confirmed.' -ForegroundColor Green

  # M-104: test-only deny of old journal DML/RPCs, followed by gated writer.
  # Install AFTER M-103, so its deliberate legacy bypass checks still run.
  & docker cp (Join-Path $root 'tests/fixtures/m104-scoped-journal-writer-cutover.sql') ('{0}:/tmp/m104-scoped-journal-writer-cutover.sql' -f $pg)
  Check 'Copy M-104 test-only journal privilege cutover'
  & docker exec $pg psql -X -v ON_ERROR_STOP=1 -U postgres -d postgres -f /tmp/m104-scoped-journal-writer-cutover.sql
  Check 'Install M-104 scoped journal writer in disposable PostgreSQL'
  & docker cp (Join-Path $root 'tests/m104-scoped-journal-writer-postgrest.test.mjs') ('{0}:/tmp/m104-scoped-journal-writer-postgrest.test.mjs' -f $node)
  Check 'Copy M-104 scoped journal HTTP tests'
  & docker exec $node node --test /tmp/m104-scoped-journal-writer-postgrest.test.mjs
  Check 'Execute M-104 scoped journal HTTP tests'
  $m104Archives=& docker exec $pg psql -X -v ON_ERROR_STOP=1 -U postgres -d postgres -t -A -c 'SELECT count(*) FROM public.student_report_draft_archives'
  Check 'M-104 verify unchanged synthetic archive count'
  if($m104Archives.Trim() -ne '13'){throw "M-104 expected thirteen unchanged synthetic archives, found $m104Archives"}
  Write-Host 'M-104 PASS: scoped journal create and replace, deny bypass, atomic rollback.' -ForegroundColor Green

  # M-105: only AFTER M-104 succeeds. Remove synthetic service_role access
  # to staff identity/session/scope tables; keep test-only guarded writer.
  & docker cp (Join-Path $root 'tests/fixtures/m105-private-staff-scope-privileges.sql') ('{0}:/tmp/m105-private-staff-scope-privileges.sql' -f $pg)
  Check 'Copy M-105 private staff and scope privilege cutover'
  & docker exec $pg psql -X -v ON_ERROR_STOP=1 -U postgres -d postgres -f /tmp/m105-private-staff-scope-privileges.sql
  Check 'Install M-105 private synthetic staff scope boundary'
  & docker cp (Join-Path $root 'tests/m105-private-staff-scope-postgrest.test.mjs') ('{0}:/tmp/m105-private-staff-scope-postgrest.test.mjs' -f $node)
  Check 'Copy M-105 HTTP privilege boundary tests'
  & docker exec $node node --test /tmp/m105-private-staff-scope-postgrest.test.mjs
  Check 'Execute M-105 HTTP privilege boundary tests'
  $m105Archives=& docker exec $pg psql -X -v ON_ERROR_STOP=1 -U postgres -d postgres -t -A -c 'SELECT count(*) FROM public.student_report_draft_archives'
  Check 'M-105 verify unchanged synthetic archives'
  if($m105Archives.Trim() -ne '13'){throw "M-105 expected thirteen unchanged synthetic archives, found $m105Archives"}
  Write-Host 'M-105 PASS: private synthetic staff/session/scope privileges; guarded journal retained.' -ForegroundColor Green

  # M-107 must be the FINAL Docker phase: M-082's direct teacher helper
  # and both legacy master DML paths must first be tested as unsafe.
  # This is never a deployable Supabase migration or school route.
  & docker cp (Join-Path $root 'tests/fixtures/m107-scoped-master-writer-cutover.sql') ('{0}:/tmp/m107-scoped-master-writer-cutover.sql' -f $pg)
  Check 'M-107 copy Docker-only shared master privilege and writer fixture'
  & docker exec $pg psql -X -v ON_ERROR_STOP=1 -U postgres -d postgres -f /tmp/m107-scoped-master-writer-cutover.sql
  Check 'M-107 install isolated shared master privilege boundary'
  # M-107 repair: old invoker reader loses FOR SHARE after epoch UPDATE revoke.
  # Install a scoped synthetic definer reader WITHOUT restoring service UPDATE.
  & docker cp (Join-Path $root 'tests/fixtures/m107-epoch-reader-privilege-fix.sql') ('{0}:/tmp/m107-epoch-reader-privilege-fix.sql' -f $pg)
  Check 'M-107 copy scoped epoch reader privilege repair'
  & docker exec $pg psql -X -v ON_ERROR_STOP=1 -U postgres -d postgres -f /tmp/m107-epoch-reader-privilege-fix.sql
  Check 'M-107 install scoped epoch reader privilege repair'
  & docker cp (Join-Path $root 'tests/m107-scoped-master-writer-postgrest.test.mjs') ('{0}:/tmp/m107-scoped-master-writer-postgrest.test.mjs' -f $node)
  Check 'M-107 copy master HTTP test'
  & docker exec $node node --test /tmp/m107-scoped-master-writer-postgrest.test.mjs
  Check 'M-107 execute guarded master HTTP test'
  $m107Archives=& docker exec $pg psql -X -v ON_ERROR_STOP=1 -U postgres -d postgres -t -A -c 'SELECT count(*) FROM public.student_report_draft_archives'
  Check 'M-107 verify unchanged synthetic archives'
  if($m107Archives.Trim() -ne '13'){throw "M-107 expected thirteen unchanged synthetic archives, found $m107Archives"}
  Write-Host 'M-107 PASS: disposable teacher and subject master writer, direct DML denied, epoch and audit rollback.' -ForegroundColor Green
  # M-108: AFTER M-107 passes, change only TEST function ownership/grants.
  # Private NOLOGIN non-BYPASSRLS owner; race tests run in disposable Docker.
  & docker cp (Join-Path $root 'tests/fixtures/m108-private-owned-master-writer.sql') ('{0}:/tmp/m108-private-owned-master-writer.sql' -f $pg)
  Check 'M-108 copy non-superuser master writer fixture'
  & docker exec $pg psql -X -v ON_ERROR_STOP=1 -U postgres -d postgres -f /tmp/m108-private-owned-master-writer.sql
  Check 'M-108 install private least-privilege master writer'
  & docker cp (Join-Path $root 'tests/m108-private-owned-master-postgrest.test.mjs') ('{0}:/tmp/m108-private-owned-master-postgrest.test.mjs' -f $node)
  Check 'M-108 copy master owner and concurrent revocation HTTP tests'
  & docker exec $node node --test /tmp/m108-private-owned-master-postgrest.test.mjs
  Check 'M-108 run master least-privilege and revocation HTTP tests'
  $m108Archives=& docker exec $pg psql -X -v ON_ERROR_STOP=1 -U postgres -d postgres -t -A -c 'SELECT count(*) FROM public.student_report_draft_archives'
  Check 'M-108 verify unchanged synthetic archives'
  if($m108Archives.Trim() -ne '13'){throw "M-108 expected thirteen unchanged synthetic archives, found $m108Archives"}
  Write-Host 'M-108 PASS: private non-superuser master owner, audit rollback and revocation races.' -ForegroundColor Green
  # M-109 runs LAST, after M-108 has actually revoked a synthetic session.
  # Role epoch and concurrent audit rollback test ONLY (disposable Docker).
  & docker cp (Join-Path $root 'tests/fixtures/m109-master-role-epoch-races.sql') ('{0}:/tmp/m109-master-role-epoch-races.sql' -f $pg)
  Check 'M-109 copy synthetic master role epoch fixture'
  & docker exec $pg psql -X -v ON_ERROR_STOP=1 -U postgres -d postgres -f /tmp/m109-master-role-epoch-races.sql
  Check 'M-109 install synthetic role transition controls'
  & docker cp (Join-Path $root 'tests/m109-master-role-epoch-postgrest.test.mjs') ('{0}:/tmp/m109-master-role-epoch-postgrest.test.mjs' -f $node)
  Check 'M-109 copy role-epoch concurrency HTTP test'
  & docker exec $node node --test /tmp/m109-master-role-epoch-postgrest.test.mjs
  Check 'M-109 execute private master role-epoch HTTP test'
  $m109Archives=& docker exec $pg psql -X -v ON_ERROR_STOP=1 -U postgres -d postgres -t -A -c 'SELECT count(*) FROM public.student_report_draft_archives'
  Check 'M-109 verify unchanged synthetic archives'
  if($m109Archives.Trim() -ne '13'){throw "M-109 expected thirteen unchanged synthetic archives, found $m109Archives"}
  Write-Host 'M-109 PASS: master role-epoch revocation, stale sessions, audit rollback and private writer.' -ForegroundColor Green
  # M-111: canonical master constraints AFTER successful M-109, Docker-only.
  & docker cp (Join-Path $root 'tests/fixtures/m111-master-canonical-db.sql') ('{0}:/tmp/m111-master-canonical-db.sql' -f $pg)
  Check 'M-111 copy canonical master SQL'
  & docker exec $pg psql -X -v ON_ERROR_STOP=1 -U postgres -d postgres -f /tmp/m111-master-canonical-db.sql
  Check 'M-111 install canonical master SQL in disposable DB'
  & docker cp (Join-Path $root 'tests/m111-master-canonical-postgrest.test.mjs') ('{0}:/tmp/m111-master-canonical-postgrest.test.mjs' -f $node)
  Check 'M-111 copy canonical master HTTP tests'
  & docker exec $node node --test /tmp/m111-master-canonical-postgrest.test.mjs
  Check 'M-111 run canonical master HTTP tests'
  $m111Archives=& docker exec $pg psql -X -v ON_ERROR_STOP=1 -U postgres -d postgres -t -A -c 'SELECT count(*) FROM public.student_report_draft_archives'
  Check 'M-111 verify unchanged synthetic archives'
  if($m111Archives.Trim() -ne '13'){throw "M-111 expected thirteen synthetic archives, found $m111Archives"}
  Write-Host 'M-111 PASS: canonical master lowercase, casefold uniqueness and audit rollback.' -ForegroundColor Green
  # M-112 dormant staff cookie bridge after M-111, disposable Docker only.
  & docker cp (Join-Path $root 'tests/fixtures/m112-staff-master-cookie-bridge.sql') ('{0}:/tmp/m112-staff-master-cookie-bridge.sql' -f $pg)
  Check 'M-112 copy synthetic staff master bridge SQL'
  & docker exec $pg psql -X -v ON_ERROR_STOP=1 -U postgres -d postgres -f /tmp/m112-staff-master-cookie-bridge.sql
  Check 'M-112 install private staff resolver in disposable DB'
  & docker exec $node mkdir -p /tmp/m112/server/api /tmp/m112/tests
  Check 'M-112 prepare isolated Node module sandbox'
  & docker cp (Join-Path $root 'package.json') ('{0}:/tmp/m112/package.json' -f $node)
  Check 'M-112 copy ESM package manifest'
  & docker cp (Join-Path $root 'server/api/_lib') ('{0}:/tmp/m112/server/api/_lib' -f $node)
  Check 'M-112 copy actual dormant staff bridge and staff session modules'
  & docker cp (Join-Path $root 'tests/m112-staff-master-cookie-postgrest.test.mjs') ('{0}:/tmp/m112/tests/m112-staff-master-cookie-postgrest.test.mjs' -f $node)
  Check 'M-112 copy real-cookie master integration HTTP test'
  & docker exec $node node --test /tmp/m112/tests/m112-staff-master-cookie-postgrest.test.mjs
  Check 'M-112 execute cookie-to-private-master HTTP test'
  $m112Archives=& docker exec $pg psql -X -v ON_ERROR_STOP=1 -U postgres -d postgres -t -A -c 'SELECT count(*) FROM public.student_report_draft_archives'
  Check 'M-112 verify unchanged synthetic archives'
  if($m112Archives.Trim() -ne '13'){throw "M-112 expected thirteen synthetic archives, found $m112Archives"}
  Write-Host 'M-112 PASS: individual staff cookie and CSRF reach private master with revocation fail-closed.' -ForegroundColor Green
  # M-113: six CRUD master actions and in-transaction source-backed row response.
  # CI-only, never deploy SQL or mount dormant server bridge to school API.
  & docker cp (Join-Path $root 'tests/fixtures/m113-master-row-transaction.sql') ('{0}:/tmp/m113-master-row-transaction.sql' -f $pg)
  Check 'M-113 copy source-backed master row fixture'
  & docker exec $pg psql -X -v ON_ERROR_STOP=1 -U postgres -d postgres -f /tmp/m113-master-row-transaction.sql
  Check 'M-113 install invoker readback wrapper in disposable DB'
  & docker exec $node mkdir -p /tmp/m113/server/api /tmp/m113/tests
  Check 'M-113 prepare isolated Node ESM sandbox'
  & docker cp (Join-Path $root 'package.json') ('{0}:/tmp/m113/package.json' -f $node)
  Check 'M-113 copy Node module configuration'
  & docker cp (Join-Path $root 'server/api/_lib') ('{0}:/tmp/m113/server/api/_lib' -f $node)
  Check 'M-113 copy actual dormant bridge source'
  & docker cp (Join-Path $root 'tests/m113-master-row-transaction-postgrest.test.mjs') ('{0}:/tmp/m113/tests/m113-master-row-transaction-postgrest.test.mjs' -f $node)
  Check 'M-113 copy six-master-operation integration tests'
  & docker exec $node node --test /tmp/m113/tests/m113-master-row-transaction-postgrest.test.mjs
  Check 'M-113 execute six master operations with DB-atomic row readback'
  $m113Archives=& docker exec $pg psql -X -v ON_ERROR_STOP=1 -U postgres -d postgres -t -A -c 'SELECT count(*) FROM public.student_report_draft_archives'
  Check 'M-113 verify unchanged synthetic archives'
  if($m113Archives.Trim() -ne '13'){throw "M-113 expected thirteen synthetic archives, found $m113Archives"}
  Write-Host 'M-113 PASS: all six master operations return DB-source rows and audit transaction.' -ForegroundColor Green

  # M-122: run AFTER all M-108/M-109 negative controls and M-113 row proofs.
  # M-121 candidate is strictly disposable and DOES NOT go to Supabase.
  & docker cp (Join-Path $root 'tests/fixtures/m121-atomic-master-bootstrap.sql') ('{0}:/tmp/m121-atomic-master-bootstrap.sql' -f $pg)
  Check 'M-122 copy private atomic bootstrap SQL candidate'
  & docker exec $pg psql -X -v ON_ERROR_STOP=1 -U postgres -d postgres -f /tmp/m121-atomic-master-bootstrap.sql
  Check 'M-122 install M-121 atomic bootstrap in disposable PostgreSQL'
  # M-123: fulfill dormant M-116 list RPC using M-121 atomic staff/epoch
  # BEFORE M-122's final synthetic session and grant revocation controls.
  # Legacy code normalization applies only to this temporary Docker DB.
  & docker cp (Join-Path $root 'tests/fixtures/m123-staff-master-scoped-list.sql') ('{0}:/tmp/m123-staff-master-scoped-list.sql' -f $pg)
  Check 'M-123 copy Docker-only atomic teacher/subject list fixture'
  & docker exec $pg psql -X -v ON_ERROR_STOP=1 -U postgres -d postgres -f /tmp/m123-staff-master-scoped-list.sql
  Check 'M-123 install private scoped master list and canonical synthetic data'
  & docker exec $node mkdir -p /tmp/m123/server/api /tmp/m123/tests
  Check 'M-123 prepare isolated Node ESM sandbox'
  & docker cp (Join-Path $root 'package.json') ('{0}:/tmp/m123/package.json' -f $node)
  Check 'M-123 copy ESM package manifest'
  & docker cp (Join-Path $root 'server/api/_lib') ('{0}:/tmp/m123/server/api/_lib' -f $node)
  Check 'M-123 copy actual M-116 preview master GET handler'
  & docker cp (Join-Path $root 'tests/m123-staff-master-list-postgrest.test.mjs') ('{0}:/tmp/m123/tests/m123-staff-master-list-postgrest.test.mjs' -f $node)
  Check 'M-123 copy internal PostgREST read and epoch-lock HTTP tests'
  & docker exec $node node --test /tmp/m123/tests/m123-staff-master-list-postgrest.test.mjs
  Check 'M-123 execute atomic teacher/subject lists and concurrent epoch update'
  $m123Archives=& docker exec $pg psql -X -v ON_ERROR_STOP=1 -U postgres -d postgres -t -A -c 'SELECT count(*) FROM public.student_report_draft_archives'
  Check 'M-123 verify unchanged synthetic archive count'
  if($m123Archives.Trim() -ne '13'){throw "M-123 expected thirteen unchanged synthetic archives, found $m123Archives"}
  Write-Host 'M-123 PASS: Docker-only scoped teacher/subject GET, canonical source and epoch lock.' -ForegroundColor Green

  # M-124: pre-insert student identity reservation after M-097 direct student
  # DML deny + M-123 master list tests; BEFORE M-122 revocation tests.
  # Restricted nonlogin owner, synthetic global create grant, and audits only.
  & docker cp (Join-Path $root 'tests/fixtures/m124-student-create-preinsert-reservation.sql') ('{0}:/tmp/m124-student-create-preinsert-reservation.sql' -f $pg)
  Check 'M-124 copy disposable scoped student creation fixture'
  & docker exec $pg psql -X -v ON_ERROR_STOP=1 -U postgres -d postgres -f /tmp/m124-student-create-preinsert-reservation.sql
  Check 'M-124 install synthetic preinsert identity lock and audit'
  & docker exec $node mkdir -p /tmp/m124/server/api /tmp/m124/tests
  Check 'M-124 prepare internal Node ESM test sandbox'
  & docker cp (Join-Path $root 'package.json') ('{0}:/tmp/m124/package.json' -f $node)
  Check 'M-124 copy package manifest'
  & docker cp (Join-Path $root 'server/api/_lib') ('{0}:/tmp/m124/server/api/_lib' -f $node)
  Check 'M-124 copy real opaque cookie digest implementation'
  & docker cp (Join-Path $root 'tests/m124-student-preinsert-postgrest.test.mjs') ('{0}:/tmp/m124/tests/m124-student-preinsert-postgrest.test.mjs' -f $node)
  Check 'M-124 copy reservation and rollback HTTP suite'
  & docker exec $node node --test /tmp/m124/tests/m124-student-preinsert-postgrest.test.mjs
  Check 'M-124 execute concurrent preinsert reservation and audit rollback proofs'
  $m124Archives=& docker exec $pg psql -X -v ON_ERROR_STOP=1 -U postgres -d postgres -t -A -c 'SELECT count(*) FROM public.student_report_draft_archives'
  Check 'M-124 verify unchanged synthetic archives'
  if($m124Archives.Trim() -ne '13'){throw "M-124 expected thirteen unchanged synthetic archives, found $m124Archives"}
  Write-Host 'M-124 PASS: Docker-only scoped student create, absent-key reservation, audit rollback.' -ForegroundColor Green

  # M-125: actual dormant Preview student CREATE handler with restricted
  # M-124 PostgREST writer. Must run AFTER M-124 / BEFORE M-122 revokes
  # synthetic sessions. No live school access, no UI activation.
  & docker cp (Join-Path $root 'tests/fixtures/m125-staff-student-row-bridge.sql') ('{0}:/tmp/m125-staff-student-row-bridge.sql' -f $pg)
  Check 'M-125 copy Docker-only source-backed student wrapper'
  & docker exec $pg psql -X -v ON_ERROR_STOP=1 -U postgres -d postgres -f /tmp/m125-staff-student-row-bridge.sql
  Check 'M-125 install invoker RPC after restricted M-124 student writer'
  & docker exec $node mkdir -p /tmp/m125/server/api /tmp/m125/tests
  Check 'M-125 prepare Docker-only Node ESM sandbox'
  & docker cp (Join-Path $root 'package.json') ('{0}:/tmp/m125/package.json' -f $node)
  Check 'M-125 copy Node package manifest'
  & docker cp (Join-Path $root 'server/api/_lib') ('{0}:/tmp/m125/server/api/_lib' -f $node)
  Check 'M-125 copy actual Preview-only student adapter and cookie verifier'
  & docker cp (Join-Path $root 'tests/m125-staff-student-preview-postgrest.test.mjs') ('{0}:/tmp/m125/tests/m125-staff-student-preview-postgrest.test.mjs' -f $node)
  Check 'M-125 copy student route/SQL integration tests'
  & docker exec $node node --test /tmp/m125/tests/m125-staff-student-preview-postgrest.test.mjs
  Check 'M-125 execute source-backed student, CSRF, negative and audit HTTP proof'
  $m125Archives=& docker exec $pg psql -X -v ON_ERROR_STOP=1 -U postgres -d postgres -t -A -c 'SELECT count(*) FROM public.student_report_draft_archives'
  Check 'M-125 verify unchanged synthetic archives'
  if($m125Archives.Trim() -ne '13'){throw "M-125 expected thirteen unchanged synthetic archives, found $m125Archives"}
  Write-Host 'M-125 PASS: dormant Preview student CREATE through real PostgREST, status/update denied.' -ForegroundColor Green

  # M-126: scoped full student UPDATE and STATUS with identity reservation,
  # CAS, exact staff student grant and immutable actor audit. Docker ONLY.
  # Install AFTER M-125; BEFORE M-122 synthetic session/grant revocations.
  & docker cp (Join-Path $root 'tests/fixtures/m126-student-update-status-transaction.sql') ('{0}:/tmp/m126-student-update-status-transaction.sql' -f $pg)
  Check 'M-126 copy disposable full student transaction SQL'
  & docker exec $pg psql -X -v ON_ERROR_STOP=1 -U postgres -d postgres -f /tmp/m126-student-update-status-transaction.sql
  Check 'M-126 install restricted UPDATE STATUS and audit fixture'
  & docker exec $node mkdir -p /tmp/m126/server/api /tmp/m126/tests
  Check 'M-126 create Docker-only Node ESM test sandbox'
  & docker cp (Join-Path $root 'package.json') ('{0}:/tmp/m126/package.json' -f $node)
  Check 'M-126 copy package manifest'
  & docker cp (Join-Path $root 'server/api/_lib') ('{0}:/tmp/m126/server/api/_lib' -f $node)
  Check 'M-126 copy opaque staff session verifier'
  & docker cp (Join-Path $root 'tests/m126-student-update-status-postgrest.test.mjs') ('{0}:/tmp/m126/tests/m126-student-update-status-postgrest.test.mjs' -f $node)
  Check 'M-126 copy student update status PostgREST tests'
  & docker exec $node node --test /tmp/m126/tests/m126-student-update-status-postgrest.test.mjs
  Check 'M-126 execute identity CAS/status audit and concurrency proofs'
  $m126Archives=& docker exec $pg psql -X -v ON_ERROR_STOP=1 -U postgres -d postgres -t -A -c 'SELECT count(*) FROM public.student_report_draft_archives'
  Check 'M-126 verify no additional synthetic archive'
  if($m126Archives.Trim() -ne '13'){throw "M-126 expected thirteen unchanged synthetic archives, found $m126Archives"}
  Write-Host 'M-126 PASS: Docker-only scoped full student UPDATE/STATUS, identity reservation and audit CAS.' -ForegroundColor Green

  # M-127: opt-in Preview UPDATE/STATUS adapter over M-126's already
  # installed restricted SQL. Synthetic Docker only; no hosted feature flag.
  # Run AFTER M-126, BEFORE M-122 revokes the synthetic session/grant.
  & docker exec $node mkdir -p /tmp/m127/server/api /tmp/m127/tests
  Check 'M-127 prepare disposable adapter sandbox'
  & docker cp (Join-Path $root 'package.json') ('{0}:/tmp/m127/package.json' -f $node)
  Check 'M-127 copy ESM package manifest'
  & docker cp (Join-Path $root 'server/api/_lib') ('{0}:/tmp/m127/server/api/_lib' -f $node)
  Check 'M-127 copy actual Preview mutation adapter and cookie verifier'
  & docker cp (Join-Path $root 'tests/m127-staff-student-mutation-postgrest.test.mjs') ('{0}:/tmp/m127/tests/m127-staff-student-mutation-postgrest.test.mjs' -f $node)
  Check 'M-127 copy internal HTTP mutation adapter tests'
  & docker exec $node node --test /tmp/m127/tests/m127-staff-student-mutation-postgrest.test.mjs
  Check 'M-127 execute guarded Preview student UPDATE STATUS source-backed proofs'
  $m127Archives=& docker exec $pg psql -X -v ON_ERROR_STOP=1 -U postgres -d postgres -t -A -c 'SELECT count(*) FROM public.student_report_draft_archives'
  Check 'M-127 verify no additional synthetic archive'
  if($m127Archives.Trim() -ne '13'){throw "M-127 expected thirteen unchanged synthetic archives, found $m127Archives"}
  Write-Host 'M-127 PASS: default-OFF Preview PATCH candidate, source-backed M-126 SQL, CAS/CSRF/actor audit.' -ForegroundColor Green

  # M-128: scoped staff student GET + trusted CAS gate revision snapshot,
  # strictly disposable test SQL; must follow M-127 and precede M-122.
  # Same lock ordering as M-126: session/grant, master epoch, gate, row.
  & docker cp (Join-Path $root 'tests/fixtures/m128-student-scoped-read-cas.sql') ('{0}:/tmp/m128-student-scoped-read-cas.sql' -f $pg)
  Check 'M-128 copy Docker-only locked student reader SQL'
  & docker exec $pg psql -X -v ON_ERROR_STOP=1 -U postgres -d postgres -f /tmp/m128-student-scoped-read-cas.sql
  Check 'M-128 install restricted student GET and CAS reader'
  & docker exec $node mkdir -p /tmp/m128/server/api /tmp/m128/tests
  Check 'M-128 prepare internal Node ESM test sandbox'
  & docker cp (Join-Path $root 'package.json') ('{0}:/tmp/m128/package.json' -f $node)
  Check 'M-128 copy ESM package manifest'
  & docker cp (Join-Path $root 'server/api/_lib') ('{0}:/tmp/m128/server/api/_lib' -f $node)
  Check 'M-128 copy actual guarded student GET and cookie/CSRF adapter'
  & docker cp (Join-Path $root 'tests/m128-staff-student-read-postgrest.test.mjs') ('{0}:/tmp/m128/tests/m128-staff-student-read-postgrest.test.mjs' -f $node)
  Check 'M-128 copy real HTTP and lock-race proof'
  & docker exec $node node --test /tmp/m128/tests/m128-staff-student-read-postgrest.test.mjs
  Check 'M-128 execute scoped GET, CAS snapshot and concurrent gate tests'
  $m128Archives=& docker exec $pg psql -X -v ON_ERROR_STOP=1 -U postgres -d postgres -t -A -c 'SELECT count(*) FROM public.student_report_draft_archives'
  Check 'M-128 verify no synthetic archives changed'
  if($m128Archives.Trim() -ne '13'){throw "M-128 expected thirteen unchanged synthetic archives, found $m128Archives"}
  Write-Host 'M-128 PASS: staff-scoped student GET+CAS, session/grant locks, same-row races and unchanged archives.' -ForegroundColor Green

  # M-129: staff-scoped, bounded student list via UUID keyset with
  # canonical source and M-059 CAS revision. Disposable SQL only.
  # Install AFTER M-128 and BEFORE M-122 session/grant revocations.
  & docker cp (Join-Path $root 'tests/fixtures/m129-student-scoped-keyset-list.sql') ('{0}:/tmp/m129-student-scoped-keyset-list.sql' -f $pg)
  Check 'M-129 copy disposable limited student listing SQL'
  & docker exec $pg psql -X -v ON_ERROR_STOP=1 -U postgres -d postgres -f /tmp/m129-student-scoped-keyset-list.sql
  Check 'M-129 install restricted source-backed staff list RPC'
  & docker exec $node mkdir -p /tmp/m129/server/api /tmp/m129/tests
  Check 'M-129 prepare isolated Node ESM test sandbox'
  & docker cp (Join-Path $root 'package.json') ('{0}:/tmp/m129/package.json' -f $node)
  Check 'M-129 copy ESM package manifest'
  & docker cp (Join-Path $root 'server/api/_lib') ('{0}:/tmp/m129/server/api/_lib' -f $node)
  Check 'M-129 copy real scoped list adapter and cookie verifier'
  & docker cp (Join-Path $root 'tests/m129-staff-student-list-postgrest.test.mjs') ('{0}:/tmp/m129/tests/m129-staff-student-list-postgrest.test.mjs' -f $node)
  Check 'M-129 copy limited keyset HTTP and concurrency test'
  & docker exec $node node --test /tmp/m129/tests/m129-staff-student-list-postgrest.test.mjs
  Check 'M-129 execute scoped pagination, scope revocation and CAS writer proof'
  $m129Archives=& docker exec $pg psql -X -v ON_ERROR_STOP=1 -U postgres -d postgres -t -A -c 'SELECT count(*) FROM public.student_report_draft_archives'
  Check 'M-129 verify synthetic parent archive unchanged'
  if($m129Archives.Trim() -ne '13'){throw "M-129 expected thirteen unchanged synthetic archives, found $m129Archives"}
  Write-Host 'M-129 PASS: bounded per-staff keyset student list, gate revisions, scoped revocation and concurrency.' -ForegroundColor Green

  # M-134 candidate: identity-only student bootstrap, before M-130 UI bridge.
  & docker cp (Join-Path $root 'tests/fixtures/m134-student-atomic-bootstrap.sql') ('{0}:/tmp/m134-student-atomic-bootstrap.sql' -f $pg)
  Check 'M-134 copy disposable student-only identity RPC'
  & docker exec $pg psql -X -v ON_ERROR_STOP=1 -U postgres -d postgres -f /tmp/m134-student-atomic-bootstrap.sql
  Check 'M-134 install restricted identity-only bootstrap'
  # M-130: browser-shaped Preview bootstrap -> M-129 list -> M-128 detail
  # -> M-127 mutation against the already restricted disposable SQL.
  # No hosted flags, school Supabase credentials, shared-admin auth or UI deployment.
  # Run AFTER M-129 and BEFORE M-122 synthetic session/grant revocation.
  & docker exec $node mkdir -p /tmp/m130/server/api /tmp/m130/src/features/admin/students /tmp/m130/tests
  Check 'M-130 prepare isolated UI bridge and API test sandbox'
  & docker cp (Join-Path $root 'package.json') ('{0}:/tmp/m130/package.json' -f $node)
  Check 'M-130 copy ESM manifest'
  & docker cp (Join-Path $root 'server/api/_lib') ('{0}:/tmp/m130/server/api/_lib' -f $node)
  Check 'M-130 copy source-backed staff student bootstrap handlers'
  & docker cp (Join-Path $root 'src/features/admin/students/staffStudentPreviewApi.js') ('{0}:/tmp/m130/src/features/admin/students/staffStudentPreviewApi.js' -f $node)
  Check 'M-130 copy actual browser-only API adapter'
  & docker cp (Join-Path $root 'tests/m130-staff-student-ui-postgrest.test.mjs') ('{0}:/tmp/m130/tests/m130-staff-student-ui-postgrest.test.mjs' -f $node)
  Check 'M-130 copy browser-to-DB integration test'
  & docker exec $node node --test /tmp/m130/tests/m130-staff-student-ui-postgrest.test.mjs
  Check 'M-130 execute real isolated browser bootstrap, GET, CAS PATCH, status proofs'
  $m130Archives=& docker exec $pg psql -X -v ON_ERROR_STOP=1 -U postgres -d postgres -t -A -c 'SELECT count(*) FROM public.student_report_draft_archives'
  Check 'M-130 verify synthetic parent archives unchanged'
  if($m130Archives.Trim() -ne '13'){throw "M-130 expected thirteen unchanged synthetic archives, found $m130Archives"}
  Write-Host 'M-130 PASS: isolated staff UI bootstrap/list/detail/edit/status over restricted PostgREST; no legacy fallback.' -ForegroundColor Green

  # M-134 real DB controls: separate synthetic identities; no effect on M-122.
  & docker cp (Join-Path $root 'tests/fixtures/m134-student-bootstrap-test-controls.sql') ('{0}:/tmp/m134-student-bootstrap-test-controls.sql' -f $pg)
  Check 'M-134 copy fixed synthetic identity and lock race controls'
  & docker exec $pg psql -X -v ON_ERROR_STOP=1 -U postgres -d postgres -f /tmp/m134-student-bootstrap-test-controls.sql
  Check 'M-134 install test-only controls'
  & docker exec $node mkdir -p /tmp/m134/server/api /tmp/m134/tests
  Check 'M-134 prepare isolated test sandbox'
  & docker cp (Join-Path $root 'package.json') ('{0}:/tmp/m134/package.json' -f $node)
  Check 'M-134 copy ESM manifest'
  & docker cp (Join-Path $root 'server/api/_lib') ('{0}:/tmp/m134/server/api/_lib' -f $node)
  Check 'M-134 copy actual student bootstrap adapter'
  & docker cp (Join-Path $root 'tests/m134-student-bootstrap-postgrest.test.mjs') ('{0}:/tmp/m134/tests/m134-student-bootstrap-postgrest.test.mjs' -f $node)
  Check 'M-134 copy real PostgREST identity and scope proof'
  & docker exec $node node --test /tmp/m134/tests/m134-student-bootstrap-postgrest.test.mjs
  Check 'M-134 execute student-only identity, scope isolation and lock races'
  $m134Archives=& docker exec $pg psql -X -v ON_ERROR_STOP=1 -U postgres -d postgres -t -A -c 'SELECT count(*) FROM public.student_report_draft_archives'
  Check 'M-134 verify unchanged synthetic archives'
  if($m134Archives.Trim() -ne '13'){throw "M-134 expected thirteen unchanged synthetic archives, found $m134Archives"}
  Write-Host 'M-134 PASS: independent student atomic identity bootstrap, exact scopes, authorization epoch and revocation locks.' -ForegroundColor Green

  # M-135: actual default rate limiter + existing PostgreSQL counter RPC.
  # No new SQL/migrations; isolated transport maps only pinned fake URL to M-077.
  & docker exec $node mkdir -p /tmp/m135/server/api /tmp/m135/tests/helpers
  Check 'M-135 prepare isolated limiter test sandbox'
  & docker cp (Join-Path $root 'package.json') ('{0}:/tmp/m135/package.json' -f $node)
  Check 'M-135 copy ESM manifest'
  & docker cp (Join-Path $root 'server/api/_lib') ('{0}:/tmp/m135/server/api/_lib' -f $node)
  Check 'M-135 copy real student handlers and rate limiter'
  & docker cp (Join-Path $root 'tests/helpers/m135-student-rate-harness.mjs') ('{0}:/tmp/m135/tests/helpers/m135-student-rate-harness.mjs' -f $node)
  Check 'M-135 copy synthetic request harness'
  & docker cp (Join-Path $root 'tests/m135-student-rate-postgrest.test.mjs') ('{0}:/tmp/m135/tests/m135-student-rate-postgrest.test.mjs' -f $node)
  Check 'M-135 copy real PostgREST limiter proof'
  & docker exec $node node --test /tmp/m135/tests/m135-student-rate-postgrest.test.mjs
  Check 'M-135 execute real counter and zero data RPC denial proof'
  $m135Archives=& docker exec $pg psql -X -v ON_ERROR_STOP=1 -U postgres -d postgres -t -A -c 'SELECT count(*) FROM public.student_report_draft_archives'
  Check 'M-135 verify unchanged synthetic archives'
  if($m135Archives.Trim() -ne '13'){throw "M-135 expected thirteen unchanged synthetic archives, found $m135Archives"}
  Write-Host 'M-135 PASS: strict student rate limits, real counter denial, unchanged source/gates/audit and no data RPC on limiter failure.' -ForegroundColor Green

  # M-136 closed-by-default DB maintenance barrier and independent test controls.
  & docker cp (Join-Path $root 'tests/fixtures/m136-student-write-maintenance.sql') ('{0}:/tmp/m136-maintenance.sql' -f $pg)
  Check 'M-136 copy disposable maintenance barrier'
  & docker exec $pg psql -X -v ON_ERROR_STOP=1 -U postgres -d postgres -f /tmp/m136-maintenance.sql
  Check 'M-136 install default closed student write barrier'
  & docker cp (Join-Path $root 'tests/fixtures/m136-student-maintenance-test-controls.sql') ('{0}:/tmp/m136-controls.sql' -f $pg)
  Check 'M-136 copy synthetic controls'
  & docker exec $pg psql -X -v ON_ERROR_STOP=1 -U postgres -d postgres -f /tmp/m136-controls.sql
  Check 'M-136 install disposable controls only'
  & docker exec $node mkdir -p /tmp/m136/server/api /tmp/m136/tests
  Check 'M-136 prepare isolated test sandbox'
  & docker cp (Join-Path $root 'package.json') ('{0}:/tmp/m136/package.json' -f $node)
  Check 'M-136 copy ESM manifest'
  & docker cp (Join-Path $root 'server/api/_lib') ('{0}:/tmp/m136/server/api/_lib' -f $node)
  Check 'M-136 copy actual cookie verifier'
  & docker cp (Join-Path $root 'tests/m136-student-maintenance-postgrest.test.mjs') ('{0}:/tmp/m136/tests/m136-student-maintenance-postgrest.test.mjs' -f $node)
  Check 'M-136 copy maintenance/rollback tests'
  & docker exec $node node --test /tmp/m136/tests/m136-student-maintenance-postgrest.test.mjs
  Check 'M-136 prove closed gate, in-flight drain and unchanged denied writes'
  Write-Host 'M-136 PASS: closed-by-default database barrier and transaction drain; no legacy fallback.' -ForegroundColor Green

  # M-111 already restored the synthetic subject grant after M-109 completed.
  # M-122 validates that exact M-111 state; never duplicate INSERT the grant.
  & docker cp (Join-Path $root 'tests/fixtures/m122-atomic-bootstrap-postgrest.sql') ('{0}:/tmp/m122-atomic-bootstrap-postgrest.sql' -f $pg)
  Check 'M-122 copy synthetic grant and race probe SQL'
  & docker exec $pg psql -X -v ON_ERROR_STOP=1 -U postgres -d postgres -f /tmp/m122-atomic-bootstrap-postgrest.sql
  Check 'M-122 install strictly synthetic revocation race probes'
  & docker exec $node mkdir -p /tmp/m122/server/api /tmp/m122/tests
  Check 'M-122 prepare isolated test Node ESM sandbox'
  & docker cp (Join-Path $root 'package.json') ('{0}:/tmp/m122/package.json' -f $node)
  Check 'M-122 copy ESM package manifest'
  & docker cp (Join-Path $root 'server/api/_lib') ('{0}:/tmp/m122/server/api/_lib' -f $node)
  Check 'M-122 copy actual staff bootstrap handler'
  & docker cp (Join-Path $root 'tests/m122-atomic-bootstrap-postgrest.test.mjs') ('{0}:/tmp/m122/tests/m122-atomic-bootstrap-postgrest.test.mjs' -f $node)
  Check 'M-122 copy disposable PostgREST HTTP regression tests'
  & docker exec $node node --test /tmp/m122/tests/m122-atomic-bootstrap-postgrest.test.mjs
  Check 'M-122 execute private atomic bootstrap/revocation/grant races'
  $m122Archives=& docker exec $pg psql -X -v ON_ERROR_STOP=1 -U postgres -d postgres -t -A -c 'SELECT count(*) FROM public.student_report_draft_archives'
  Check 'M-122 verify unchanged synthetic archives'
  if($m122Archives.Trim() -ne '13'){throw "M-122 expected thirteen unchanged synthetic archives, found $m122Archives"}
  Write-Host 'M-122 PASS: Docker-only atomic bootstrap, session and grant revocation races; no source bypass.' -ForegroundColor Green
  # M-137: compose the earlier OIDC store with the final disposable privilege state.
  # No new hosted migration or credential. The original M-045 SQL is CI-only.
  & docker cp (Join-Path $root 'tests/fixtures/m045-oidc-atomic-store.sql') ('{0}:/tmp/m137-oidc.sql' -f $pg)
  Check 'M-137 copy disposable OIDC store'
  & docker exec $pg psql -X -v ON_ERROR_STOP=1 -U postgres -d postgres -f /tmp/m137-oidc.sql
  Check 'M-137 install disposable OIDC store for composed review'
  & docker exec $pg psql -X -v ON_ERROR_STOP=1 -U postgres -d postgres -c "NOTIFY pgrst, 'reload schema'"
  Check 'M-137 reload synthetic PostgREST schema'
  & docker cp (Join-Path $root 'tests/m137-catalog-review.sql') ('{0}:/tmp/m137-catalog.sql' -f $pg)
  Check 'M-137 copy read-only catalog assertions'
  & docker exec $pg psql -X -v ON_ERROR_STOP=1 -U postgres -d postgres -f /tmp/m137-catalog.sql
  Check 'M-137 inspect effective privileges, RLS, role memberships and known auth conflicts'
  & docker exec $node mkdir -p /tmp/m137/server/api /tmp/m137/tests
  Check 'M-137 prepare isolated Node review'
  & docker cp (Join-Path $root 'package.json') ('{0}:/tmp/m137/package.json' -f $node)
  Check 'M-137 copy ESM manifest'
  & docker cp (Join-Path $root 'server/api/_lib') ('{0}:/tmp/m137/server/api/_lib' -f $node)
  Check 'M-137 copy actual auth stores'
  & docker cp (Join-Path $root 'tests/m137-auth-privilege-postgrest.test.mjs') ('{0}:/tmp/m137/tests/m137-auth-privilege-postgrest.test.mjs' -f $node)
  Check 'M-137 copy real auth privilege proof'
  & docker exec $node node --test /tmp/m137/tests/m137-auth-privilege-postgrest.test.mjs
  Check 'M-137 observe actual M-045, revoked M-047, absent M-117 and available M-112'
  $m137Archives=& docker exec $pg psql -X -v ON_ERROR_STOP=1 -U postgres -d postgres -t -A -c 'SELECT count(*) FROM public.student_report_draft_archives'
  Check 'M-137 verify unchanged synthetic archives'
  if($m137Archives.Trim() -ne '13'){throw "M-137 expected thirteen synthetic archives, found $m137Archives"}
  Write-Host 'M-137 PASS: REVIEW ONLY/BLOCKED; actual catalog and auth incompatibility evidence, no hosted approval.' -ForegroundColor Green
  # M-138 only after historical M-137 negative control. No hosted migration.
  & docker cp (Join-Path $root 'tests/fixtures/m138-private-oidc-session-lifecycle.sql') ('{0}:/tmp/m138-auth.sql' -f $pg)
  Check 'M-138 copy restricted lifecycle'
  & docker exec $pg psql -X -v ON_ERROR_STOP=1 -U postgres -d postgres -f /tmp/m138-auth.sql
  Check 'M-138 install and verify restricted auth catalog'
  & docker cp (Join-Path $root 'tests/fixtures/m138-auth-test-controls.sql') ('{0}:/tmp/m138-controls.sql' -f $pg)
  Check 'M-138 copy synthetic identity provisioning controls'
  & docker exec $pg psql -X -v ON_ERROR_STOP=1 -U postgres -d postgres -f /tmp/m138-controls.sql
  Check 'M-138 synthetic provisioning only'
  & docker exec $node mkdir -p /tmp/m138/server/api /tmp/m138/tests
  Check 'M-138 prepare isolated Node ESM'
  & docker cp (Join-Path $root 'package.json') ('{0}:/tmp/m138/package.json' -f $node)
  Check 'M-138 copy ESM manifest'
  & docker cp (Join-Path $root 'server/api/_lib') ('{0}:/tmp/m138/server/api/_lib' -f $node)
  Check 'M-138 copy actual OIDC and session handlers'
  & docker cp (Join-Path $root 'tests/m138-private-auth-postgrest.test.mjs') ('{0}:/tmp/m138/tests/m138-private-auth-postgrest.test.mjs' -f $node)
  Check 'M-138 copy composed real PostgREST tests'
  & docker exec $node node --test /tmp/m138/tests/m138-private-auth-postgrest.test.mjs
  Check 'M-138 verify actual signed callback, private attempts, scoped session and logout'
  $m138Archives=& docker exec $pg psql -X -v ON_ERROR_STOP=1 -U postgres -d postgres -t -A -c 'SELECT count(*) FROM public.student_report_draft_archives'
  Check 'M-138 verify unchanged synthetic archives'
  if($m138Archives.Trim() -ne '13'){throw "M-138 expected thirteen synthetic archives, found $m138Archives"}
  Write-Host 'M-138 PASS: restricted private OIDC/session lifecycle, composed signed callback and logout; no legacy regrant.' -ForegroundColor Green
  # M-140 follows all historical counselor and M-138 proofs; isolated candidate only.
  & docker cp (Join-Path $root 'tests/fixtures/m140-counselor-scoped-writer.sql') ('{0}:/tmp/m140-writer.sql' -f $pg)
  Check 'M-140 copy restricted counselor writer'
  & docker exec $pg psql -X -v ON_ERROR_STOP=1 -U postgres -d postgres -f /tmp/m140-writer.sql
  Check 'M-140 install restricted writer and revoke legacy DML/RPCs'
  & docker cp (Join-Path $root 'tests/fixtures/m140-counselor-test-controls.sql') ('{0}:/tmp/m140-controls.sql' -f $pg)
  Check 'M-140 copy synthetic controls'
  & docker exec $pg psql -X -v ON_ERROR_STOP=1 -U postgres -d postgres -f /tmp/m140-controls.sql
  Check 'M-140 provision isolated counselor session and exact grant'
  & docker exec $node mkdir -p /tmp/m140/server/api /tmp/m140/tests
  Check 'M-140 prepare isolated Node ESM'
  & docker cp (Join-Path $root 'package.json') ('{0}:/tmp/m140/package.json' -f $node)
  Check 'M-140 copy ESM manifest'
  & docker cp (Join-Path $root 'server/api/_lib') ('{0}:/tmp/m140/server/api/_lib' -f $node)
  Check 'M-140 copy actual counselor writer'
  & docker cp (Join-Path $root 'tests/m140-counselor-writer-postgrest.test.mjs') ('{0}:/tmp/m140/tests/m140-counselor-writer-postgrest.test.mjs' -f $node)
  Check 'M-140 copy actual PostgREST tests'
  & docker exec $node node --test /tmp/m140/tests/m140-counselor-writer-postgrest.test.mjs
  Check 'M-140 scoped create/edit/submit, auto inclusion, audit rollback and revocation race'
  $m140Archives=& docker exec $pg psql -X -v ON_ERROR_STOP=1 -U postgres -d postgres -t -A -c 'SELECT count(*) FROM public.student_report_draft_archives'
  Check 'M-140 verify unchanged synthetic archives'
  if($m140Archives.Trim() -ne '13'){throw "M-140 expected thirteen synthetic archives, found $m140Archives"}
  Write-Host 'M-140 PASS: counselor writer scoped, raw DML and old review retired; submitted auto-inclusion preserved.' -ForegroundColor Green
  # M-141 standalone counselor credentials and scoped reads; disposable only.
  foreach($file in @('m141-counselor-session-lifecycle.sql','m141-counselor-test-controls.sql')){
    & docker cp (Join-Path $root ('tests/fixtures/'+$file)) ('{0}:/tmp/{1}' -f $pg,$file)
    Check 'M-141 copy isolated SQL'
    & docker exec $pg psql -X -v ON_ERROR_STOP=1 -U postgres -d postgres -f ('/tmp/'+$file)
    Check 'M-141 install isolated SQL'
  }
  & docker exec $node mkdir -p /tmp/m141/server/api /tmp/m141/tests
  Check 'M-141 prepare ESM sandbox'
  & docker cp (Join-Path $root 'package.json') ('{0}:/tmp/m141/package.json' -f $node)
  Check 'M-141 manifest'
  & docker cp (Join-Path $root 'server/api/_lib') ('{0}:/tmp/m141/server/api/_lib' -f $node)
  Check 'M-141 real HTTP adapters'
  & docker cp (Join-Path $root 'tests/m141-counselor-postgrest.test.mjs') ('{0}:/tmp/m141/tests/m141-counselor-postgrest.test.mjs' -f $node)
  Check 'M-141 test file'
  & docker exec $node node --test /tmp/m141/tests/m141-counselor-postgrest.test.mjs
  Check 'M-141 login, scoped read, M-140 submit, revoke races and logout'
  Write-Host 'M-141 PASS: individual counselor sessions/scoped reads and revocation; disposable only.' -ForegroundColor Green
  # M-142A restricted counselor administration, disposable only.
  foreach($file in @('m142-counselor-administration.sql','m142-counselor-administration-navigation.sql','m142-counselor-administration-test-seed.sql')){
    & docker cp (Join-Path $root ('tests/fixtures/'+$file)) ('{0}:/tmp/{1}' -f $pg,$file)
    Check 'M-142A copy isolated SQL'
    & docker exec $pg psql -X -v ON_ERROR_STOP=1 -U postgres -d postgres -f ('/tmp/'+$file)
    Check 'M-142A install isolated SQL'
  }
  $m142Closed=& docker exec $pg psql -X -v ON_ERROR_STOP=1 -U postgres -d postgres -t -A -c "select public.m142_admin(encode(extensions.digest(convert_to('jurnalgenius:staff-session:v1:m142'||repeat('Z',39),'UTF8'),'sha256'),'hex'),'read_account','10000000-0000-4000-8000-000000000142',null,null,null,null,null,null,null)->>'code'"
  Check 'M-142A verify default closed'
  if($m142Closed.Trim() -ne 'ADMIN_BLOCKED'){throw 'M142_DEFAULT_NOT_CLOSED'}
  & docker exec $pg psql -X -v ON_ERROR_STOP=1 -U postgres -d postgres -c 'update m140_counselor_private.admin_control set enabled=true where singleton'
  Check 'M-142A enable only disposable control'
  & docker exec $node mkdir -p /tmp/m142/server/api /tmp/m142/tests
  Check 'M-142A prepare ESM sandbox'
  & docker cp (Join-Path $root 'package.json') ('{0}:/tmp/m142/package.json' -f $node)
  Check 'M-142A manifest'
  & docker cp (Join-Path $root 'server/api/_lib') ('{0}:/tmp/m142/server/api/_lib' -f $node)
  Check 'M-142A actual password hash helper'
  & docker cp (Join-Path $root 'tests/m142-counselor-administration-postgrest.test.mjs') ('{0}:/tmp/m142/tests/m142-counselor-administration-postgrest.test.mjs' -f $node)
  Check 'M-142A copy tests'
  & docker exec $node node --test /tmp/m142/tests/m142-counselor-administration-postgrest.test.mjs
  Check 'M-142A account CAS, grant scope and revocation'
  Write-Host 'M-142A PASS: restricted counselor administration; disposable only.' -ForegroundColor Green
  Write-Host "Verified repository commit: $sha"
}
finally{
  for($i=$containers.Count-1;$i -ge 0;$i--){
    & docker rm -f $containers[$i] 1>$null 2>$null
    if($LASTEXITCODE -ne 0){Write-Warning "Could not remove test container $($containers[$i])"}
  }
  if($created){
    & docker network rm $network 1>$null 2>$null
    if($LASTEXITCODE -ne 0){Write-Warning "Could not remove test network $network"}
  }
  Write-Host 'M-077 cleanup: temporary containers and network removed or reported.'
}

