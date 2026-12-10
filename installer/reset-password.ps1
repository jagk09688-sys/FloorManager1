# FloorManager - set a new password for a login (e.g. a forgotten admin password).
# Run it with RESET-PASSWORD.bat in the main folder. Nothing else is changed.

$ErrorActionPreference = 'Stop'
$Backend = Join-Path (Split-Path -Parent $PSScriptRoot) 'Backened'

function Read-Secret($prompt) {
  $s = Read-Host $prompt -AsSecureString
  return [Runtime.InteropServices.Marshal]::PtrToStringAuto([Runtime.InteropServices.Marshal]::SecureStringToBSTR($s))
}

Write-Host "========================================" -ForegroundColor Cyan
Write-Host " FloorManager - Reset a login password"   -ForegroundColor Cyan
Write-Host "========================================" -ForegroundColor Cyan

if (-not (Test-Path (Join-Path $Backend '.env'))) {
  Write-Host "FloorManager is not installed yet: run INSTALL.bat first." -ForegroundColor Red
  exit 1
}

$email = Read-Host "Login email (Enter for admin@flooringjunction.com.au)"
if (-not $email) { $email = 'admin@flooringjunction.com.au' }

while ($true) {
  $pass = Read-Secret "New password (at least 10 characters)"
  if ($pass.Length -lt 10) { Write-Host "Too short - use at least 10 characters." -ForegroundColor Yellow; continue }
  $again = Read-Secret "Type it again"
  if ($pass -ne $again) { Write-Host "The two passwords don't match - try again." -ForegroundColor Yellow; continue }
  break
}

Push-Location $Backend
try {
  $env:ADMIN_EMAIL = $email
  $env:ADMIN_PASSWORD = $pass
  & node scripts/seedAdmin.js
  $ok = ($LASTEXITCODE -eq 0)
} finally {
  Remove-Item Env:ADMIN_PASSWORD -ErrorAction SilentlyContinue
  Pop-Location
}

Write-Host ""
if ($ok) {
  Write-Host "Done. Log in with $email and the new password." -ForegroundColor Green
  Write-Host "(If it says 'Too many failed attempts', restart the PC or wait 15 minutes.)"
} else {
  Write-Host "Could not set the password - see the message above." -ForegroundColor Red
  exit 1
}
