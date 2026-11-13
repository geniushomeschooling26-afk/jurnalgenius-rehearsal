$ErrorActionPreference = 'Stop'
$base = 'http://localhost:3000'
$repoRoot = Split-Path -Parent $PSScriptRoot
$session = New-Object Microsoft.PowerShell.Commands.WebRequestSession
$previousExpect100Continue = [System.Net.ServicePointManager]::Expect100Continue
[System.Net.ServicePointManager]::Expect100Continue = $false

function Read-LocalEnvValue([string]$Name) {
    $envPath = Join-Path $repoRoot '.env.local'
    if (-not (Test-Path $envPath)) { return '' }
    $line = Get-Content $envPath | Where-Object { $_ -like "$Name=*" } | Select-Object -First 1
    if (-not $line) { return '' }
    return $line.Substring($Name.Length + 1)
}

function Remove-SmokeTeacher([string]$TeacherId) {
    if (-not $TeacherId) { return }
    $url = Read-LocalEnvValue 'SUPABASE_URL'
    $secret = Read-LocalEnvValue 'SUPABASE_SECRET_KEY'
    if (-not $url -or -not $secret) { return }
    $headers = @{ apikey = $secret; Authorization = "Bearer $secret" }
    try {
        Invoke-RestMethod -Uri "$url/rest/v1/teachers?id=eq.$TeacherId" -Method Delete -Headers $headers | Out-Null
    } catch {
        Write-Warning 'Cleanup teacher smoke gagal; jalankan scripts/local-reset.ps1 jika ingin mengembalikan seed.'
    }
}

Write-Host 'P26D admin teachers local smoke test'
$securePassword = Read-Host 'Password admin lokal' -AsSecureString
$pointer = [IntPtr]::Zero
$plainPassword = $null
$createdTeacherId = ''

try {
    $pointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($securePassword)
    $plainPassword = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($pointer)
    $loginBody = @{ password = $plainPassword } | ConvertTo-Json -Compress

    $login = Invoke-RestMethod -Uri "$base/api/admin/login" -Method Post -WebSession $session -ContentType 'application/json' -Body $loginBody
    if (-not $login.authenticated) { throw 'Login admin gagal.' }
    Write-Host 'OK  login admin'

    $list = Invoke-RestMethod -Uri "$base/api/admin/teachers" -Method Get -WebSession $session
    if (@($list.teachers).Count -lt 2) { throw 'Daftar pengajar seed tidak ditemukan.' }
    Write-Host 'OK  list pengajar dari Supabase lokal'

    $stamp = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()
    $createBody = @{ name = "Kak Smoke $stamp"; code = "kak-smoke-$stamp" } | ConvertTo-Json -Compress
    $created = Invoke-RestMethod -Uri "$base/api/admin/teachers" -Method Post -WebSession $session -ContentType 'application/json' -Body $createBody
    $createdTeacherId = [string]$created.teacher.id
    if (-not $createdTeacherId -or -not $created.teacher.isActive) { throw 'Create pengajar tidak valid.' }
    Write-Host 'OK  tambah pengajar'

    $editBody = @{ name = "Kak Smoke Edit $stamp"; code = "kak-smoke-edit-$stamp" } | ConvertTo-Json -Compress
    $edited = Invoke-RestMethod -Uri "$base/api/admin/teachers/$createdTeacherId" -Method Patch -WebSession $session -ContentType 'application/json' -Body $editBody
    if ($edited.teacher.name -ne "Kak Smoke Edit $stamp") { throw 'Edit pengajar tidak tersimpan.' }
    Write-Host 'OK  edit pengajar'

    $statusBody = @{ isActive = $false } | ConvertTo-Json -Compress
    $disabled = Invoke-RestMethod -Uri "$base/api/admin/teachers/$createdTeacherId/status" -Method Patch -WebSession $session -ContentType 'application/json' -Body $statusBody
    if ($disabled.teacher.isActive) { throw 'Nonaktifkan pengajar gagal.' }
    Write-Host 'OK  nonaktifkan pengajar'

    $statusBody = @{ isActive = $true } | ConvertTo-Json -Compress
    $enabled = Invoke-RestMethod -Uri "$base/api/admin/teachers/$createdTeacherId/status" -Method Patch -WebSession $session -ContentType 'application/json' -Body $statusBody
    if (-not $enabled.teacher.isActive) { throw 'Aktifkan pengajar gagal.' }
    Write-Host 'OK  aktifkan kembali pengajar'

    try {
        $duplicateBody = @{ name = 'kak demo'; code = "duplicate-$stamp" } | ConvertTo-Json -Compress
        Invoke-RestMethod -Uri "$base/api/admin/teachers" -Method Post -WebSession $session -ContentType 'application/json' -Body $duplicateBody | Out-Null
        throw 'Duplicate nama seharusnya ditolak.'
    } catch {
        if ($_.Exception.Response -and [int]$_.Exception.Response.StatusCode -eq 409) {
            Write-Host 'OK  duplicate pengajar ditolak'
        } elseif ($_.Exception.Message -eq 'Duplicate nama seharusnya ditolak.') {
            throw
        } else {
            throw
        }
    }

    $logout = Invoke-RestMethod -Uri "$base/api/admin/session" -Method Delete -WebSession $session
    if ($logout.authenticated) { throw 'Logout admin gagal.' }
    Write-Host 'OK  logout admin'
    Write-Host 'P26D ADMIN TEACHERS LOCAL SMOKE TEST PASSED'
}
finally {
    Remove-SmokeTeacher $createdTeacherId
    if ($pointer -ne [IntPtr]::Zero) {
        [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($pointer)
    }
    $plainPassword = $null
    [System.Net.ServicePointManager]::Expect100Continue = $previousExpect100Continue
}
