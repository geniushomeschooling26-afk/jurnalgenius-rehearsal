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

function Remove-SmokeStudent([string]$StudentId) {
    if (-not $StudentId) { return }
    $url = Read-LocalEnvValue 'SUPABASE_URL'
    $secret = Read-LocalEnvValue 'SUPABASE_SECRET_KEY'
    if (-not $url -or -not $secret) { return }
    $headers = @{ apikey = $secret; Authorization = "Bearer $secret" }
    try {
        Invoke-RestMethod -Uri "$url/rest/v1/students?id=eq.$StudentId" -Method Delete -Headers $headers | Out-Null
    } catch {
        Write-Warning 'Cleanup student smoke gagal; jalankan scripts/local-reset.ps1 jika ingin mengembalikan seed.'
    }
}

Write-Host 'P26E admin students local smoke test'
$securePassword = Read-Host 'Password admin lokal' -AsSecureString
$pointer = [IntPtr]::Zero
$plainPassword = $null
$createdStudentIds = @()

try {
    $pointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($securePassword)
    $plainPassword = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($pointer)
    $loginBody = @{ password = $plainPassword } | ConvertTo-Json -Compress

    $login = Invoke-RestMethod -Uri "$base/api/admin/login" -Method Post -WebSession $session -ContentType 'application/json' -Body $loginBody
    if (-not $login.authenticated) { throw 'Login admin gagal.' }
    Write-Host 'OK  login admin'

    $list = Invoke-RestMethod -Uri "$base/api/admin/students" -Method Get -WebSession $session
    if (@($list.students).Count -lt 6) { throw 'Daftar siswa seed tidak ditemukan.' }
    Write-Host 'OK  list siswa dari Supabase lokal'

    $stamp = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()
    $code = "SMOKE-$stamp"
    $createBody = @{ name = "Siswa Smoke $stamp"; code = $code; level = 'SMP'; category = 'Independent'; displayAll = $false } | ConvertTo-Json -Compress
    $created = Invoke-RestMethod -Uri "$base/api/admin/students" -Method Post -WebSession $session -ContentType 'application/json' -Body $createBody
    $createdId = [string]$created.student.id
    $createdStudentIds += $createdId
    if (-not $createdId -or -not $created.student.isActive -or $created.student.displayAll) { throw 'Create siswa tidak valid.' }
    Write-Host 'OK  tambah siswa'

    $editBody = @{ name = "Siswa Smoke Edit $stamp"; code = $code; level = 'SD'; category = 'Independent'; displayAll = $true } | ConvertTo-Json -Compress
    $edited = Invoke-RestMethod -Uri "$base/api/admin/students/$createdId" -Method Patch -WebSession $session -ContentType 'application/json' -Body $editBody
    if ($edited.student.name -ne "Siswa Smoke Edit $stamp" -or -not $edited.student.displayAll -or $edited.student.level -ne 'SD') { throw 'Edit siswa tidak tersimpan.' }
    Write-Host 'OK  edit siswa'

    $sameCodeBody = @{ name = "Siswa Smoke Kategori $stamp"; code = $code; level = 'SD'; category = 'SD'; displayAll = $true } | ConvertTo-Json -Compress
    $sameCode = Invoke-RestMethod -Uri "$base/api/admin/students" -Method Post -WebSession $session -ContentType 'application/json' -Body $sameCodeBody
    $sameCodeId = [string]$sameCode.student.id
    $createdStudentIds += $sameCodeId
    if (-not $sameCodeId) { throw 'Kode lintas kategori seharusnya boleh.' }
    Write-Host 'OK  kode sama pada kategori berbeda diizinkan'

    try {
        $duplicateBody = @{ name = "Siswa Smoke Duplikat $stamp"; code = $code.ToLower(); level = 'SD'; category = 'SD'; displayAll = $true } | ConvertTo-Json -Compress
        Invoke-RestMethod -Uri "$base/api/admin/students" -Method Post -WebSession $session -ContentType 'application/json' -Body $duplicateBody | Out-Null
        throw 'Duplicate kode+kategori seharusnya ditolak.'
    } catch {
        if ($_.Exception.Response -and [int]$_.Exception.Response.StatusCode -eq 409) {
            Write-Host 'OK  duplicate kode+kategori ditolak'
        } elseif ($_.Exception.Message -eq 'Duplicate kode+kategori seharusnya ditolak.') {
            throw
        } else {
            throw
        }
    }

    $statusBody = @{ isActive = $false } | ConvertTo-Json -Compress
    $disabled = Invoke-RestMethod -Uri "$base/api/admin/students/$createdId/status" -Method Patch -WebSession $session -ContentType 'application/json' -Body $statusBody
    if ($disabled.student.isActive) { throw 'Nonaktifkan siswa gagal.' }
    Write-Host 'OK  nonaktifkan siswa'

    $statusBody = @{ isActive = $true } | ConvertTo-Json -Compress
    $enabled = Invoke-RestMethod -Uri "$base/api/admin/students/$createdId/status" -Method Patch -WebSession $session -ContentType 'application/json' -Body $statusBody
    if (-not $enabled.student.isActive) { throw 'Aktifkan siswa gagal.' }
    Write-Host 'OK  aktifkan kembali siswa'

    $logout = Invoke-RestMethod -Uri "$base/api/admin/session" -Method Delete -WebSession $session
    if ($logout.authenticated) { throw 'Logout admin gagal.' }
    Write-Host 'OK  logout admin'
    Write-Host 'P26E ADMIN STUDENTS LOCAL SMOKE TEST PASSED'
}
finally {
    foreach ($studentId in $createdStudentIds) { Remove-SmokeStudent $studentId }
    if ($pointer -ne [IntPtr]::Zero) {
        [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($pointer)
    }
    $plainPassword = $null
    [System.Net.ServicePointManager]::Expect100Continue = $previousExpect100Continue
}
