$ErrorActionPreference = 'Stop'

$repoRoot = Split-Path -Parent $PSScriptRoot
Set-Location $repoRoot

$previousPreference = $ErrorActionPreference
try {
    $ErrorActionPreference = 'Continue'
    $statusLines = & npx --yes supabase@2.113.0 status -o env 2>$null
    $exitCode = $LASTEXITCODE
}
finally {
    $ErrorActionPreference = $previousPreference
}

$vars = @{}
foreach ($line in $statusLines) {
    if ($line -match '^([A-Z0-9_]+)=(.*)$') {
        $key = $Matches[1]
        $value = $Matches[2].Trim().Trim('"')
        $vars[$key] = $value
    }
}

$apiUrl = $vars['API_URL']
$serviceRole = $vars['SERVICE_ROLE_KEY']
if (-not $apiUrl -or -not $serviceRole) {
    if ($exitCode -ne 0) {
        throw "Supabase lokal belum siap. `supabase status -o env` exit code $exitCode dan credential core tidak ditemukan. Jalankan scripts/local-start.ps1 terlebih dahulu."
    }
    throw 'API_URL atau SERVICE_ROLE_KEY tidak ditemukan dari `supabase status -o env`.'
}

if ($exitCode -ne 0) {
    Write-Host "Supabase CLI melaporkan optional service berhenti (exit code $exitCode), tetapi API lokal aktif. Melanjutkan..." -ForegroundColor Yellow
}

$envPath = Join-Path $repoRoot '.env.local'
$current = @{}
if (Test-Path $envPath) {
    foreach ($line in Get-Content $envPath) {
        if ($line -match '^([A-Z0-9_]+)=(.*)$') {
            $current[$Matches[1]] = $Matches[2]
        }
    }
}

$current['SUPABASE_URL'] = $apiUrl
$current['SUPABASE_SECRET_KEY'] = $serviceRole
if (-not $current.ContainsKey('SUPABASE_WEBHOOK_SECRET')) {
    $current['SUPABASE_WEBHOOK_SECRET'] = ([guid]::NewGuid().ToString('N') + [guid]::NewGuid().ToString('N'))
}
$current['ALLOWED_ORIGIN'] = 'http://localhost:3000,http://127.0.0.1:3000'
$current['GAS_WEB_APP_URL'] = ''
$current['GAS_API_SECRET'] = ''

$order = @(
    'SUPABASE_URL',
    'SUPABASE_SECRET_KEY',
    'SUPABASE_WEBHOOK_SECRET',
    'ALLOWED_ORIGIN',
    'GAS_WEB_APP_URL',
    'GAS_API_SECRET'
)

$lines = foreach ($key in $order) { "$key=$($current[$key])" }
foreach ($key in ($current.Keys | Sort-Object)) {
    if ($order -notcontains $key) { $lines += "$key=$($current[$key])" }
}
[System.IO.File]::WriteAllLines($envPath, $lines, (New-Object System.Text.UTF8Encoding($false)))

Write-Host "Local env diperbarui: $envPath"
Write-Host "SUPABASE_URL=$apiUrl"
Write-Host 'SUPABASE_SECRET_KEY=<hidden>'
