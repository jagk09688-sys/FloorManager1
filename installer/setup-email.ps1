# FloorManager - set up (or change) the Gmail account quotes and invoices are sent from,
# then send a test email. Run it with SETUP-EMAIL.bat in the main folder.

$ErrorActionPreference = 'Stop'
$Backend = Join-Path (Split-Path -Parent $PSScriptRoot) 'Backened'
$EnvFile = Join-Path $Backend '.env'

function Read-Secret($prompt) {
  $s = Read-Host $prompt -AsSecureString
  return [Runtime.InteropServices.Marshal]::PtrToStringAuto([Runtime.InteropServices.Marshal]::SecureStringToBSTR($s))
}

Write-Host "========================================" -ForegroundColor Cyan
Write-Host " FloorManager - Email setup"              -ForegroundColor Cyan
Write-Host "========================================" -ForegroundColor Cyan

if (-not (Test-Path $EnvFile)) {
  Write-Host "FloorManager is not installed yet: run INSTALL.bat first." -ForegroundColor Red
  exit 1
}

Write-Host ""
Write-Host "Quotes and invoices are sent from one Gmail account. You need its App Password:"
Write-Host "  1. Sign in to that Gmail account, open myaccount.google.com > Security"
Write-Host "  2. Turn on 2-Step Verification"
Write-Host "  3. Search 'App passwords', create one called FloorManager, copy the 16 letters"
Write-Host ""

do { $user = (Read-Host "Gmail address to send from").Trim() } while ($user -notmatch '^[^@\s]+@[^@\s]+\.[^@\s]+$')
do {
  $pass = (Read-Secret "App Password (16 letters)") -replace '\s', ''
  if ($pass.Length -ne 16) { Write-Host "An App Password is 16 letters - check and try again." -ForegroundColor Yellow }
} while ($pass.Length -ne 16)
$name = Read-Host "Sender name customers see (Enter for Carpet World Hallam)"
if (-not $name) { $name = 'Carpet World Hallam' }

# Update only the email lines in Backened\.env; keep everything else
$set = [ordered]@{
  SMTP_HOST = 'smtp.gmail.com'
  SMTP_PORT = '587'
  SMTP_USER = $user
  SMTP_PASS = $pass
  SMTP_FROM = "`"$name <$user>`""
}
$seen = @{}
$lines = foreach ($l in (Get-Content $EnvFile)) {
  $k = ($l -split '=', 2)[0].Trim()
  if ($set.Contains($k)) { $seen[$k] = $true; "$k=$($set[$k])" } else { $l }
}
foreach ($k in $set.Keys) { if (-not $seen[$k]) { $lines += "$k=$($set[$k])" } }
Set-Content -Path $EnvFile -Value $lines -Encoding ascii
Write-Host "Saved to Backened\.env" -ForegroundColor Green

# Send a test email to the same address
Write-Host ""
Write-Host "Sending a test email to $user ..."
Push-Location $Backend
try {
  & node -e @"
require('dotenv').config();
const t = require('nodemailer').createTransport({ host: process.env.SMTP_HOST, port: +process.env.SMTP_PORT,
  auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS } });
t.sendMail({ from: process.env.SMTP_FROM, to: process.env.SMTP_USER, subject: 'FloorManager test email',
  text: 'Email is set up. Quotes and invoices will be sent from this address.' })
 .then(() => { console.log('OK'); process.exit(0); })
 .catch(e => { console.log((e.code === 'EAUTH' || /535/.test(String(e.response))) ? 'LOGIN' : 'FAIL: ' + e.message); process.exit(1); });
"@
  $ok = ($LASTEXITCODE -eq 0)
} finally { Pop-Location }

Write-Host ""
if (-not $ok) {
  Write-Host "The test email failed. Usually the App Password is wrong or belongs to another Gmail" -ForegroundColor Red
  Write-Host "account, or 2-Step Verification is off. Run SETUP-EMAIL.bat again to retry." -ForegroundColor Red
  exit 1
}
Write-Host "Test email sent - check the inbox of $user." -ForegroundColor Green

# Restart the backend so it uses the new settings (installed copy runs under pm2)
if (Get-Command pm2 -ErrorAction SilentlyContinue) {
  & pm2 restart fm-backend --update-env | Out-Null
  & pm2 save | Out-Null
  Write-Host "FloorManager restarted with the new email settings." -ForegroundColor Green
} else {
  Write-Host "Restart FloorManager (or the PC) so it uses the new email settings." -ForegroundColor Yellow
}
