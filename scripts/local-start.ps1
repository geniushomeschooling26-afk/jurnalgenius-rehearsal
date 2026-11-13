$ErrorActionPreference = 'Stop'

$repoRoot = Split-Path -Parent $PSScriptRoot
Set-Location $repoRoot

function Invoke-NativeChecked {
    param(
        [Parameter(Mandatory = $true)][scriptblock]$Command,
        [Parameter(Mandatory = $true)][string]$FailureMessage,
        [switch]$Quiet
    )

    $previousPreference = $ErrorActionPreference
    try {
        # Windows PowerShell 5.1 can promote stderr from native tools to
        # NativeCommandError when ErrorActionPreference=Stop, even when the
        # native process exits successfully. Check LASTEXITCODE instead.
        $ErrorActionPreference = 'Continue'
        if ($Quiet) {
            & $Command *> $null
        } else {
            & $Command
        }
        $exitCode = $LASTEXITCODE
    }
    finally {
        $ErrorActionPreference = $previousPreference
    }

    if ($exitCode -ne 0) {
        throw "$FailureMessage (exit code $exitCode)"
    }
}


function Repair-EnvLocalEncoding {
    $envPath = Join-Path $repoRoot '.env.local'
    if (-not (Test-Path $envPath)) { return }

    # Windows PowerShell 5.1 writes a UTF-8 BOM with Set-Content -Encoding UTF8.
    # Supabase's dotenv parser rejects that BOM as part of the first variable name.
    $content = [System.IO.File]::ReadAllText($envPath)
    [System.IO.File]::WriteAllText(
        $envPath,
        $content,
        (New-Object System.Text.UTF8Encoding($false))
    )
}

Repair-EnvLocalEncoding

Write-Host 'Checking Docker...'
Invoke-NativeChecked -Command { docker info } -FailureMessage 'Docker Desktop belum berjalan. Start Docker Desktop lalu ulangi command ini.' -Quiet

if (-not (Test-Path 'supabase/config.toml')) {
    Write-Host 'Initializing Supabase local config...'
    Invoke-NativeChecked -Command { npx --yes supabase@2.113.0 init } -FailureMessage 'supabase init gagal.'
}

Write-Host 'Starting local Supabase...'
Invoke-NativeChecked -Command { npx --yes supabase@2.113.0 start } -FailureMessage 'supabase start gagal.'

Write-Host 'Resetting local DB + applying migrations + seed...'
Invoke-NativeChecked -Command { npx --yes supabase@2.113.0 db reset } -FailureMessage 'supabase db reset gagal.'

& "$PSScriptRoot/local-refresh-env.ps1"

$envContent = Get-Content '.env.local' -Raw
if ($envContent -notmatch '(?m)^ADMIN_PASSWORD_HASH=' -or $envContent -notmatch '(?m)^ADMIN_SESSION_SECRET=') {
    & "$PSScriptRoot/local-admin.ps1"
}

Write-Host ''
Write-Host 'LOCAL DATABASE + ADMIN AUTH READY'
Write-Host 'Next: powershell -ExecutionPolicy Bypass -File scripts/local-dev.ps1'
