$ErrorActionPreference = 'Stop'
$repoRoot = Split-Path -Parent $PSScriptRoot
Set-Location $repoRoot

$previousPreference = $ErrorActionPreference
try {
    $ErrorActionPreference = 'Continue'
    & npx --yes supabase@2.113.0 stop
    $exitCode = $LASTEXITCODE
}
finally {
    $ErrorActionPreference = $previousPreference
}

if ($exitCode -ne 0) { throw "supabase stop gagal. (exit code $exitCode)" }
