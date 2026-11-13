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

function Remove-SmokeSubject([string]$SubjectId) {
    if (-not $SubjectId) { return }
    $url = Read-LocalEnvValue 'SUPABASE_URL'
    $secret = Read-LocalEnvValue 'SUPABASE_SECRET_KEY'
    if (-not $url -or -not $secret) { return }
    $headers = @{ apikey = $secret; Authorization = "Bearer $secret" }
    try {
        Invoke-RestMethod -Uri "$url/rest/v1/subjects?id=eq.$SubjectId" -Method Delete -Headers $headers | Out-Null
    } catch {
        Write-Warning 'Cleanup subject smoke gagal; jalankan scripts/local-reset.ps1 jika ingin mengembalikan seed.'
    }
}

Write-Host 'P26F admin subjects local smoke test'
$securePassword = Read-Host 'Password admin lokal' -AsSecureString
$pointer = [IntPtr]::Zero
$plainPassword = $null
$createdSubjectId = ''

try {
    $pointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($securePassword)
    $plainPassword = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($pointer)
    $loginBody = @{ password = $plainPassword } | ConvertTo-Json -Compress

    $login = Invoke-RestMethod -Uri "$base/api/admin/login" -Method Post -WebSession $session -ContentType 'application/json' -Body $loginBody
    if (-not $login.authenticated) { throw 'Login admin gagal.' }
    Write-Host 'OK  login admin'

    $list = Invoke-RestMethod -Uri "$base/api/admin/subjects" -Method Get -WebSession $session
    if (@($list.subjects).Count -lt 4) { throw 'Daftar mata pelajaran seed tidak ditemukan.' }
    Write-Host 'OK  list mata pelajaran dari Supabase lokal'

    $stamp = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()
    $code = "smoke-subject-$stamp"
    $createBody = @{ name = "Mata Pelajaran Smoke $stamp"; code = $code } | ConvertTo-Json -Compress
    $created = Invoke-RestMethod -Uri "$base/api/admin/subjects" -Method Post -WebSession $session -ContentType 'application/json' -Body $createBody
    $createdSubjectId = [string]$created.subject.id
    if (-not $createdSubjectId -or -not $created.subject.isActive -or $created.subject.code -ne $code) { throw 'Create mata pelajaran tidak valid.' }
    Write-Host 'OK  tambah mata pelajaran'

    $editCode = "smoke-subject-edit-$stamp"
    $editBody = @{ name = "Mata Pelajaran Smoke Edit $stamp"; code = $editCode } | ConvertTo-Json -Compress
    $edited = Invoke-RestMethod -Uri "$base/api/admin/subjects/$createdSubjectId" -Method Patch -WebSession $session -ContentType 'application/json' -Body $editBody
    if ($edited.subject.name -ne "Mata Pelajaran Smoke Edit $stamp" -or $edited.subject.code -ne $editCode) { throw 'Edit mata pelajaran tidak tersimpan.' }
    Write-Host 'OK  edit mata pelajaran'

    try {
        $duplicateBody = @{ name = "MATEMATIKA"; code = "kode-lain-$stamp" } | ConvertTo-Json -Compress
        Invoke-RestMethod -Uri "$base/api/admin/subjects" -Method Post -WebSession $session -ContentType 'application/json' -Body $duplicateBody | Out-Null
        throw 'Duplicate nama mata pelajaran seharusnya ditolak.'
    } catch {
        if ($_.Exception.Response -and [int]$_.Exception.Response.StatusCode -eq 409) {
            Write-Host 'OK  duplicate nama/kode ditolak'
        } elseif ($_.Exception.Message -eq 'Duplicate nama mata pelajaran seharusnya ditolak.') {
            throw
        } else {
            throw
        }
    }

    $statusBody = @{ isActive = $false } | ConvertTo-Json -Compress
    $disabled = Invoke-RestMethod -Uri "$base/api/admin/subjects/$createdSubjectId/status" -Method Patch -WebSession $session -ContentType 'application/json' -Body $statusBody
    if ($disabled.subject.isActive) { throw 'Nonaktifkan mata pelajaran gagal.' }
    Write-Host 'OK  nonaktifkan mata pelajaran'

    $statusBody = @{ isActive = $true } | ConvertTo-Json -Compress
    $enabled = Invoke-RestMethod -Uri "$base/api/admin/subjects/$createdSubjectId/status" -Method Patch -WebSession $session -ContentType 'application/json' -Body $statusBody
    if (-not $enabled.subject.isActive) { throw 'Aktifkan mata pelajaran gagal.' }
    Write-Host 'OK  aktifkan kembali mata pelajaran'

    $logout = Invoke-RestMethod -Uri "$base/api/admin/session" -Method Delete -WebSession $session
    if ($logout.authenticated) { throw 'Logout admin gagal.' }
    Write-Host 'OK  logout admin'
    Write-Host 'P26F ADMIN SUBJECTS LOCAL SMOKE TEST PASSED'
}
finally {
    Remove-SmokeSubject $createdSubjectId
    if ($pointer -ne [IntPtr]::Zero) {
        [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($pointer)
    }
    $plainPassword = $null
    [System.Net.ServicePointManager]::Expect100Continue = $previousExpect100Continue
}
