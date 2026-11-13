$ErrorActionPreference = 'Stop'
$repoRoot = Split-Path -Parent $PSScriptRoot
Set-Location $repoRoot

$envPath = Join-Path $repoRoot '.env.local'
if (Test-Path $envPath) {
    $content = [System.IO.File]::ReadAllText($envPath)
    [System.IO.File]::WriteAllText(
        $envPath,
        $content,
        (New-Object System.Text.UTF8Encoding($false))
    )
}

$previousPreference = $ErrorActionPreference
try {
    $ErrorActionPreference = 'Continue'
    & npx --yes supabase@2.113.0 db reset
    $exitCode = $LASTEXITCODE
}
finally {
    $ErrorActionPreference = $previousPreference
}

if ($exitCode -ne 0) { throw "supabase db reset gagal. (exit code $exitCode)" }
& "$PSScriptRoot/local-refresh-env.ps1"
Write-Host 'Database lokal kembali ke dummy seed awal.'
