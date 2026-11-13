$ErrorActionPreference = 'Stop'
$repoRoot = Split-Path -Parent $PSScriptRoot
Set-Location $repoRoot

if (-not (Test-Path '.env.local')) {
    throw '.env.local belum ada. Jalankan scripts/local-start.ps1 terlebih dahulu.'
}

& "$PSScriptRoot/local-refresh-env.ps1"

function Import-LocalEnv {
    param([Parameter(Mandatory = $true)][string]$Path)

    foreach ($line in Get-Content $Path) {
        if ($line -match '^\s*$' -or $line -match '^\s*#') { continue }
        if ($line -notmatch '^([A-Z0-9_]+)=(.*)$') { continue }

        $key = $Matches[1]
        $value = $Matches[2]
        [Environment]::SetEnvironmentVariable($key, $value, 'Process')
    }
}

Import-LocalEnv -Path (Join-Path $repoRoot '.env.local')

$required = @(
    'SUPABASE_URL',
    'SUPABASE_SECRET_KEY',
    'ADMIN_PASSWORD_HASH',
    'ADMIN_SESSION_SECRET'
)
foreach ($key in $required) {
    $value = [Environment]::GetEnvironmentVariable($key, 'Process')
    if ([string]::IsNullOrWhiteSpace($value)) {
        throw "Environment lokal $key kosong. Jalankan scripts/local-start.ps1 terlebih dahulu."
    }
}

$localConfig = Join-Path $repoRoot 'vercel.local.json'
if (-not (Test-Path $localConfig)) {
    throw 'vercel.local.json tidak ditemukan. File ini diperlukan agar routing SPA production tidak mengganggu Vite dev modules.'
}

Write-Host 'Local server env loaded into the current process.'
Write-Host "SUPABASE_URL=$env:SUPABASE_URL"
Write-Host 'SUPABASE_SECRET_KEY=<hidden>'
Write-Host 'ADMIN_PASSWORD_HASH=<hidden>'
Write-Host 'ADMIN_SESSION_SECRET=<hidden>'
Write-Host 'Using vercel.local.json (production SPA rewrite disabled for local dev).'
Write-Host 'Starting Jurnal Genius at http://localhost:3000 ...'

$previousPreference = $ErrorActionPreference
try {
    $ErrorActionPreference = 'Continue'
    & npx --yes vercel@58.9.0 dev --listen 3000 --local-config $localConfig
    $exitCode = $LASTEXITCODE
}
finally {
    $ErrorActionPreference = $previousPreference
}

if ($exitCode -ne 0) { throw "vercel dev berhenti dengan error. (exit code $exitCode)" }
