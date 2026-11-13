$ErrorActionPreference = 'Stop'
$base = 'http://localhost:3000'
$session = New-Object Microsoft.PowerShell.Commands.WebRequestSession
$previousExpect100Continue = [System.Net.ServicePointManager]::Expect100Continue
[System.Net.ServicePointManager]::Expect100Continue = $false

Write-Host 'P26H admin sync local smoke test'
$securePassword = Read-Host 'Password admin lokal' -AsSecureString
$pointer = [IntPtr]::Zero
$plainPassword = $null

try {
    $pointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($securePassword)
    $plainPassword = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($pointer)
    $loginBody = @{ password = $plainPassword } | ConvertTo-Json -Compress

    $login = Invoke-RestMethod -Uri "$base/api/admin/login" -Method Post -WebSession $session -ContentType 'application/json' -Body $loginBody
    if (-not $login.authenticated) { throw 'Login admin gagal.' }
    Write-Host 'OK  login admin'

    $result = Invoke-RestMethod -Uri "$base/api/admin/sync" -Method Get -WebSession $session
    if (-not $result.success -or $result.source -ne 'supabase') { throw 'Status sinkronisasi tidak berasal dari Supabase.' }
    Write-Host 'OK  status sinkronisasi membaca Supabase lokal'

    $sync = $result.sync
    if ([int]$sync.synced -lt 5 -or [int]$sync.pending -lt 1) { throw 'Hitungan sync lebih kecil dari seed lokal.' }
    if ([int]$sync.failed -lt 0) { throw 'Hitungan failed tidak valid.' }
    Write-Host 'OK  KPI sync konsisten dengan seed lokal'

    $issueCount = @($sync.issues).Count
    if ($issueCount -ne ([int]$sync.pending + [int]$sync.failed)) {
        if (-not $sync.truncated) { throw 'Jumlah issue tidak konsisten dengan pending + failed.' }
    }
    Write-Host 'OK  daftar masalah sinkronisasi konsisten'

    if ($sync.configured) { throw 'Google Sheet mirror seharusnya tidak dikonfigurasi pada local dev.' }
    Write-Host 'OK  Google Sheet mirror tetap nonaktif di local dev'

    $pending = @($sync.issues | Where-Object { $_.status -eq 'pending' } | Select-Object -First 1)
    if ($pending.Count -eq 0) { throw 'Seed pending journal tidak ditemukan.' }
    $retryBody = @{ journalId = [string]$pending[0].id } | ConvertTo-Json -Compress
    try {
        Invoke-RestMethod -Uri "$base/api/admin/sync-retry" -Method Post -WebSession $session -ContentType 'application/json' -Body $retryBody | Out-Null
        throw 'Retry lokal seharusnya ditolak ketika GAS tidak dikonfigurasi.'
    } catch {
        if ($_.Exception.Response -and [int]$_.Exception.Response.StatusCode -eq 409) {
            Write-Host 'OK  retry lokal ditolak aman saat GAS nonaktif'
        } elseif ($_.Exception.Message -eq 'Retry lokal seharusnya ditolak ketika GAS tidak dikonfigurasi.') {
            throw
        } else {
            throw
        }
    }

    $logout = Invoke-RestMethod -Uri "$base/api/admin/session" -Method Delete -WebSession $session
    if ($logout.authenticated) { throw 'Logout admin gagal.' }
    Write-Host 'OK  logout admin'
    Write-Host 'P26H ADMIN SYNC LOCAL SMOKE TEST PASSED'
}
finally {
    if ($pointer -ne [IntPtr]::Zero) {
        [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($pointer)
    }
    $plainPassword = $null
    [System.Net.ServicePointManager]::Expect100Continue = $previousExpect100Continue
}
