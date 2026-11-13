$ErrorActionPreference = 'Stop'
$repoRoot = Split-Path -Parent $PSScriptRoot
Set-Location $repoRoot

$routerPath = Join-Path $repoRoot 'server\api\router.js'
$entryPath = Join-Path $repoRoot 'api\index.js'
if (-not (Test-Path $routerPath)) {
    throw 'server/api/router.js tidak ditemukan. Extract paket P27 Hobby ke root project terlebih dahulu.'
}
if (-not (Test-Path $entryPath)) {
    throw 'api/index.js tidak ditemukan. Extract paket P27 Hobby ke root project terlebih dahulu.'
}

Get-ChildItem (Join-Path $repoRoot 'api') -Force |
    Where-Object { $_.Name -ne 'index.js' } |
    Remove-Item -Recurse -Force

Write-Host 'API Vercel dikonsolidasikan ke api/index.js.'
Write-Host 'Implementasi endpoint berada di server/api/.'
Write-Host 'Menjalankan function budget smoke test...'
& npm run 'smoke:function-budget'
if ($LASTEXITCODE -ne 0) {
    throw "Function budget smoke test gagal. (exit code $LASTEXITCODE)"
}
