# M-072 - local disposable PostgreSQL 16 smoke for M-065.
# No school databases, Docker published ports, persistent data, or Windows psql.
#Requires -Version 5.1

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
$repoRoot = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$expectedBranch = 'feat/counselor-report-foundation'

function Assert-ExitCode {
  param([string]$Operation)
  if ($LASTEXITCODE -ne 0) {
    throw "$Operation failed with exit code $LASTEXITCODE"
  }
}

if (-not (Get-Command docker -ErrorAction SilentlyContinue)) {
  throw 'Docker CLI unavailable. Install/start Docker Desktop first.'
}
if (-not (Get-Command git -ErrorAction SilentlyContinue)) {
  throw 'Git is required to verify the checked-out branch.'
}
$actualBranch = & git -C $repoRoot branch --show-current
Assert-ExitCode 'Read git branch'
if ($actualBranch -ne $expectedBranch) {
  throw "Expected branch $expectedBranch but found $actualBranch"
}
$changes = & git -C $repoRoot status --porcelain
Assert-ExitCode 'Inspect working tree'
if ($changes) {
  throw 'Working tree has uncommitted changes. Preserve them before recording a SHA-specific M-072 result.'
}
$head = & git -C $repoRoot rev-parse HEAD
Assert-ExitCode 'Read git commit'
Write-Host "M-072 test commit: $head"

$osType = & docker info --format '{{.OSType}}'
if ($LASTEXITCODE -ne 0) {
  throw 'Docker Desktop Linux engine is not running. Start Docker Desktop and re-run.'
}
if ($osType.Trim() -ne 'linux') {
  throw "Docker is using $osType containers, not Linux containers."
}

$container = 'jurnalgenius-m072-' + [guid]::NewGuid().ToString('N').Substring(0, 8)
$started = $false
$sqlFiles = @(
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
  'tests/m058-atomic-snapshot-smoke.sql'
  'tests/m074-valid-archive-idempotency-smoke.sql'
  'tests/m076-submitted-counselor-activities-smoke.sql'
)

try {
  # The Docker engine may download postgres:16 on first use. The running test
  # container is network-isolated and exposes NO TCP port to Windows or LAN.
  & docker run --detach --rm --network none --name $container --env POSTGRES_PASSWORD=m072-disposable-only postgres:16
  Assert-ExitCode 'Create isolated PostgreSQL 16 container'
  $started = $true

  # M-075: The official postgres image briefly starts a TEMPORARY server
  # during initialization. pg_isready can report success against that server,
  # which then exits before the final postgres PID 1 begins accepting SQL.
  # Wait for the final main process AND a successful SQL query instead.
  Write-Host 'M-075: waiting for final PostgreSQL process and SQL readiness.'
  $ready = $false
  for ($attempt = 0; $attempt -lt 90; $attempt++) {
    $pidOne = & docker exec $container cat /proc/1/comm 2>$null
    if ($LASTEXITCODE -eq 0 -and $pidOne -and $pidOne.Trim() -eq 'postgres') {
      $probe = & docker exec $container psql -X -v ON_ERROR_STOP=1 -U postgres -d postgres -t -A -c 'SELECT 1' 2>$null
      if ($LASTEXITCODE -eq 0 -and $probe -and $probe.Trim() -eq '1') {
        $ready = $true
        break
      }
    }
    Start-Sleep -Milliseconds 500
  }
  if (-not $ready) {
    & docker logs $container
    throw 'Final PostgreSQL server did not become SQL-ready; check Docker log.'
  }

  & docker exec $container psql -X -v ON_ERROR_STOP=1 -U postgres -d postgres -c 'CREATE SCHEMA IF NOT EXISTS extensions'
  Assert-ExitCode 'Create isolated extensions schema'
  foreach ($role in @('anon', 'authenticated', 'service_role')) {
    & docker exec $container psql -X -v ON_ERROR_STOP=1 -U postgres -d postgres -c "CREATE ROLE $role"
    Assert-ExitCode "Create disposable role $role"
  }
  & docker exec $container psql -X -v ON_ERROR_STOP=1 -U postgres -d postgres -c 'ALTER ROLE service_role BYPASSRLS'
  Assert-ExitCode 'Set disposable service role RLS semantics'

  foreach ($relative in $sqlFiles) {
    $source = Join-Path $repoRoot ($relative.Replace('/', [IO.Path]::DirectorySeparatorChar))
    if (-not (Test-Path -LiteralPath $source -PathType Leaf)) {
      throw "Required SQL file missing: $relative"
    }
    $fileName = Split-Path $relative -Leaf
    $destination = '{0}:/tmp/{1}' -f $container, $fileName
    Write-Host "M-072 SQL: $relative"
    & docker cp $source $destination
    Assert-ExitCode "Copy SQL: $relative"
    & docker exec $container psql -X -v ON_ERROR_STOP=1 -U postgres -d postgres -f "/tmp/$fileName"
    Assert-ExitCode "Execute SQL: $relative"
  }

  $archiveCount = & docker exec $container psql -X -v ON_ERROR_STOP=1 -U postgres -d postgres -t -A -c 'SELECT count(*) FROM public.student_report_draft_archives'
  Assert-ExitCode 'Check disposable archive remained empty'
  if ($archiveCount.Trim() -ne '0') {
    throw "Smoke tests unexpectedly persisted $archiveCount archive rows."
  }
  Write-Host 'M-072 PASS: M-065 SQL negative smoke succeeded; no archives persisted.' -ForegroundColor Green
  Write-Host 'M-074 PASS: synthetic archive creation, reuse, and rejection SQL smoke succeeded; no archives persisted.' -ForegroundColor Green
  Write-Host 'M-076 PASS: submitted counselor, nonempty journal, and stale sources validated; no archives persisted.' -ForegroundColor Green
  Write-Host "Verified repository commit: $head"
} finally {
  if ($started) {
    Write-Host 'M-072 cleanup: removing isolated PostgreSQL container.'
    & docker rm -f $container 1>$null 2>$null
    if ($LASTEXITCODE -ne 0) {
      Write-Warning "Failed to remove temporary container $container; inspect with docker ps -a."
    }
  }
}
