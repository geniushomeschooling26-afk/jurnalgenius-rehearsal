$ErrorActionPreference = 'Stop'
$base = 'http://localhost:3000'
$session = New-Object Microsoft.PowerShell.Commands.WebRequestSession
$previousExpect100Continue = [System.Net.ServicePointManager]::Expect100Continue

# Windows PowerShell 5.1 / HttpWebRequest may send `Expect: 100-continue`
# for POST requests. `vercel dev` proxies requests through Undici, which does
# not support the Expect request header. Disable it for this smoke-test process.
[System.Net.ServicePointManager]::Expect100Continue = $false

Write-Host 'P26C local smoke test'
$securePassword = Read-Host 'Password admin lokal' -AsSecureString
$pointer = [IntPtr]::Zero
$plainPassword = $null

try {
    $pointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($securePassword)
    $plainPassword = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($pointer)
    $body = @{ password = $plainPassword } | ConvertTo-Json -Compress

    $login = Invoke-RestMethod `
        -Uri "$base/api/admin/login" `
        -Method Post `
        -WebSession $session `
        -ContentType 'application/json' `
        -Body $body

    if (-not $login.authenticated) {
        throw 'Login admin tidak menghasilkan authenticated=true.'
    }
    Write-Host 'OK  login admin'

    $status = Invoke-RestMethod `
        -Uri "$base/api/admin/session" `
        -Method Get `
        -WebSession $session

    if (-not $status.authenticated) {
        throw 'Cookie session admin tidak valid.'
    }
    Write-Host 'OK  HttpOnly session'

    $recap = Invoke-RestMethod `
        -Uri "$base/api/admin/recap?month=2026-08" `
        -Method Get `
        -WebSession $session

    $demoCount = @($recap.sessions | Where-Object { $_.teacher -eq 'Kak Demo' }).Count
    $ujiCount = @($recap.sessions | Where-Object { $_.teacher -eq 'Kak Uji' }).Count

    if ($demoCount -ne 3 -or $ujiCount -ne 2) {
        throw "Rekap dummy tidak sesuai. Kak Demo=$demoCount, Kak Uji=$ujiCount"
    }
    Write-Host 'OK  live recap Supabase local (Kak Demo=3, Kak Uji=2)'

    $logout = Invoke-RestMethod `
        -Uri "$base/api/admin/session" `
        -Method Delete `
        -WebSession $session

    if ($logout.authenticated) {
        throw 'Logout admin gagal.'
    }
    Write-Host 'OK  logout admin'
    Write-Host 'P26C LOCAL SMOKE TEST PASSED'
}
finally {
    if ($pointer -ne [IntPtr]::Zero) {
        [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($pointer)
    }
    $plainPassword = $null
    [System.Net.ServicePointManager]::Expect100Continue = $previousExpect100Continue
}
