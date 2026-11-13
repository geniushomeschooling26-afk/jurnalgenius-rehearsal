$ErrorActionPreference = 'Stop'
$base = 'http://localhost:3000'
$session = New-Object Microsoft.PowerShell.Commands.WebRequestSession
$previousExpect100Continue = [System.Net.ServicePointManager]::Expect100Continue
[System.Net.ServicePointManager]::Expect100Continue = $false

Write-Host 'P26G admin dashboard local smoke test'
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

    $result = Invoke-RestMethod -Uri "$base/api/admin/dashboard?month=2026-08" -Method Get -WebSession $session
    if (-not $result.success -or $result.source -ne 'supabase') { throw 'Dashboard tidak berasal dari Supabase.' }
    $dashboard = $result.dashboard
    Write-Host 'OK  dashboard membaca Supabase lokal'

    $rankingTotal = 0
    @($dashboard.teacherSessions) | ForEach-Object { $rankingTotal += [int]$_.sessionsCount }
    if ($rankingTotal -ne [int]$dashboard.sessionCount) { throw 'Total ranking pengajar tidak sama dengan total sesi.' }
    Write-Host 'OK  total sesi konsisten dengan ranking pengajar'

    if ([int]$dashboard.studentRecords -ne ([int]$dashboard.present + [int]$dashboard.absent)) {
        throw 'Total partisipasi tidak konsisten.'
    }
    Write-Host 'OK  total kehadiran konsisten'

    $demo = @($dashboard.teacherSessions | Where-Object { $_.teacher -eq 'Kak Demo' } | Select-Object -First 1)
    $uji = @($dashboard.teacherSessions | Where-Object { $_.teacher -eq 'Kak Uji' } | Select-Object -First 1)
    if ($demo.Count -eq 0 -or [int]$demo[0].sessionsCount -lt 3) { throw 'Seed sesi Kak Demo tidak ditemukan.' }
    if ($uji.Count -eq 0 -or [int]$uji[0].sessionsCount -lt 2) { throw 'Seed sesi Kak Uji tidak ditemukan.' }
    Write-Host 'OK  ranking seed Kak Demo>=3, Kak Uji>=2'

    if ([int]$dashboard.activeTeachers -lt 2 -or [int]$dashboard.activeStudents -lt 6 -or [int]$dashboard.activeSubjects -lt 4) {
        throw 'Hitungan master data aktif lebih kecil dari seed lokal.'
    }
    Write-Host 'OK  KPI master data aktif terbaca'

    if (@($dashboard.recentSessions).Count -gt 5) { throw 'Aktivitas terbaru melebihi batas 5 jurnal.' }
    Write-Host 'OK  aktivitas terbaru maksimal 5 jurnal'

    $logout = Invoke-RestMethod -Uri "$base/api/admin/session" -Method Delete -WebSession $session
    if ($logout.authenticated) { throw 'Logout admin gagal.' }
    Write-Host 'OK  logout admin'
    Write-Host 'P26G ADMIN DASHBOARD LOCAL SMOKE TEST PASSED'
}
finally {
    if ($pointer -ne [IntPtr]::Zero) {
        [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($pointer)
    }
    $plainPassword = $null
    [System.Net.ServicePointManager]::Expect100Continue = $previousExpect100Continue
}
