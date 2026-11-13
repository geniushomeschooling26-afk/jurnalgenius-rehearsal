$ErrorActionPreference = 'Stop'
$repoRoot = Split-Path -Parent $PSScriptRoot
Set-Location $repoRoot

if (-not (Test-Path '.env.local')) {
    throw '.env.local belum ada. Jalankan scripts/local-start.ps1 terlebih dahulu.'
}

Write-Host 'Set password ADMIN LOCAL. Password ini hanya untuk environment lokal.'
$securePassword = Read-Host 'Password admin lokal (minimal 8 karakter)' -AsSecureString
$pointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($securePassword)

try {
    $plainPassword = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($pointer)
    $generated = $plainPassword | node "$PSScriptRoot/generate-admin-credentials.mjs"
    if ($LASTEXITCODE -ne 0) { throw 'Gagal membuat credential admin lokal.' }
}
finally {
    if ($pointer -ne [IntPtr]::Zero) { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($pointer) }
    $plainPassword = $null
}

$newValues = @{}
foreach ($line in $generated) {
    if ($line -match '^([A-Z0-9_]+)=(.*)$') { $newValues[$Matches[1]] = $Matches[2] }
}
if (-not $newValues['ADMIN_PASSWORD_HASH'] -or -not $newValues['ADMIN_SESSION_SECRET']) {
    throw 'Credential admin yang dihasilkan tidak lengkap.'
}

$current = @{}
foreach ($line in Get-Content '.env.local') {
    if ($line -match '^([A-Z0-9_]+)=(.*)$') { $current[$Matches[1]] = $Matches[2] }
}
$current['ADMIN_PASSWORD_HASH'] = $newValues['ADMIN_PASSWORD_HASH']
$current['ADMIN_SESSION_SECRET'] = $newValues['ADMIN_SESSION_SECRET']

$order = @(
    'SUPABASE_URL', 'SUPABASE_SECRET_KEY', 'SUPABASE_WEBHOOK_SECRET',
    'ADMIN_PASSWORD_HASH', 'ADMIN_SESSION_SECRET', 'ALLOWED_ORIGIN',
    'GAS_WEB_APP_URL', 'GAS_API_SECRET'
)
$lines = foreach ($key in $order) { if ($current.ContainsKey($key)) { "$key=$($current[$key])" } }
foreach ($key in ($current.Keys | Sort-Object)) {
    if ($order -notcontains $key) { $lines += "$key=$($current[$key])" }
}
$envPath = Join-Path $repoRoot '.env.local'
[System.IO.File]::WriteAllLines($envPath, $lines, (New-Object System.Text.UTF8Encoding($false)))

Write-Host 'Credential admin lokal tersimpan di .env.local.'
Write-Host 'Session lama otomatis tidak berlaku karena session secret baru dibuat.'
