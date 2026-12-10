# FloorManager - installs and starts the app on a Windows PC.
# Run it with INSTALL.bat (in the folder above). Safe to run again: it keeps
# the existing settings (Backened\.env) and data, and just updates the app.

$ErrorActionPreference = 'Stop'
$Root     = Split-Path -Parent $PSScriptRoot
$Backend  = Join-Path $Root 'Backened'
$Frontend = Join-Path $Root 'frontend'
$EnvFile  = Join-Path $Backend '.env'
$Port     = 3000
$DbName   = 'flooring_junction'

function Step($t) { Write-Host ""; Write-Host "==> $t" -ForegroundColor Cyan }
function Fail($t) { Write-Host ""; Write-Host "ERROR: $t" -ForegroundColor Red; exit 1 }
function Run($exe, [string[]]$argv) {
  & $exe @argv
  if ($LASTEXITCODE -ne 0) { Fail "$exe $($argv -join ' ') failed" }
}
function Refresh-Path {
  $env:Path = [Environment]::GetEnvironmentVariable('Path', 'Machine') + ';' + [Environment]::GetEnvironmentVariable('Path', 'User')
}
function Find-Psql {
  $c = Get-Command psql -ErrorAction SilentlyContinue
  if ($c) { return $c.Source }
  $hit = Get-ChildItem 'C:\Program Files\PostgreSQL\*\bin\psql.exe' -ErrorAction SilentlyContinue | Sort-Object FullName -Descending | Select-Object -First 1
  if ($hit) { return $hit.FullName }
  return $null
}
function Find-Python {
  foreach ($cmd in @('py', 'python')) {
    if (Get-Command $cmd -ErrorAction SilentlyContinue) {
      try {
        $exe = (& $cmd -c "import sys; print(sys.executable)" 2>$null | Select-Object -First 1)
        if ($LASTEXITCODE -eq 0 -and $exe -and (Test-Path $exe)) { return $exe.Trim() }
      } catch { }
    }
  }
  return $null
}
function Read-Secret($prompt) {
  $s = Read-Host $prompt -AsSecureString
  return [Runtime.InteropServices.Marshal]::PtrToStringAuto([Runtime.InteropServices.Marshal]::SecureStringToBSTR($s))
}

Write-Host "========================================" -ForegroundColor Cyan
Write-Host " FloorManager - Install / Update"         -ForegroundColor Cyan
Write-Host "========================================" -ForegroundColor Cyan

# -- 1. Programs the app needs ------------------------------------------------
Step "Checking Node.js, Python and PostgreSQL"
$missing = @()
if (-not (Get-Command node -ErrorAction SilentlyContinue)) { $missing += @{ id = 'OpenJS.NodeJS.LTS';        name = 'Node.js' } }
if (-not (Find-Python))                                    { $missing += @{ id = 'Python.Python.3.12';       name = 'Python' } }
if (-not (Find-Psql))                                      { $missing += @{ id = 'PostgreSQL.PostgreSQL.16'; name = 'PostgreSQL' } }

if ($missing.Count) {
  if (-not (Get-Command winget -ErrorAction SilentlyContinue)) {
    Fail ("Please install: " + (($missing | ForEach-Object { $_.name }) -join ', ') + ", then run INSTALL.bat again.")
  }
  foreach ($m in $missing) {
    Write-Host "Installing $($m.name)..."
    if ($m.name -eq 'PostgreSQL') {
      Write-Host "  The PostgreSQL setup will ask for a password for the 'postgres' user." -ForegroundColor Yellow
      Write-Host "  Choose one, WRITE IT DOWN - this installer asks for it next." -ForegroundColor Yellow
      winget install --id $m.id -e --accept-package-agreements --accept-source-agreements --interactive
    } else {
      winget install --id $m.id -e --accept-package-agreements --accept-source-agreements
    }
  }
  Refresh-Path
  if (-not (Get-Command node -ErrorAction SilentlyContinue) -or -not (Find-Python) -or -not (Find-Psql)) {
    Fail "Programs were installed. Close this window and run INSTALL.bat again."
  }
}
$Psql   = Find-Psql
$Python = Find-Python
Write-Host "Node $(node -v) | $Python | $Psql"

# -- 2. PDF library -----------------------------------------------------------
Step "Installing the PDF library (reportlab)"
Run $Python @('-m', 'pip', 'install', '--quiet', '--upgrade', 'reportlab')

# -- 3. Settings (Backened\.env) and database --------------------------------
$newInstall = -not (Test-Path $EnvFile)
if ($newInstall) {
  Step "First-time setup"
  $pgPass = Read-Secret "PostgreSQL password (the one chosen when PostgreSQL was installed)"
  $env:PGPASSWORD = $pgPass
  & $Psql -U postgres -h localhost -tAc "SELECT 1" | Out-Null
  if ($LASTEXITCODE -ne 0) { Fail "Could not log in to PostgreSQL as 'postgres' with that password." }

  $exists = & $Psql -U postgres -h localhost -tAc "SELECT 1 FROM pg_database WHERE datname='$DbName'"
  if ("$exists".Trim() -ne '1') {
    Run $Psql @('-U', 'postgres', '-h', 'localhost', '-c', "CREATE DATABASE $DbName")
  }

  Write-Host ""
  Write-Host "Email for sending quotes/invoices (Gmail with an App Password). Leave blank to set up later with SETUP-EMAIL.bat." -ForegroundColor Yellow
  $smtpUser = Read-Host "Sender email"
  $smtpPass = if ($smtpUser) { Read-Secret "App Password for $smtpUser" } else { '' }

  $bytes = New-Object byte[] 48
  [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($bytes)
  $jwt = [Convert]::ToBase64String($bytes)
  $dbUrl = "postgresql://postgres:$([Uri]::EscapeDataString($pgPass))@localhost:5432/$DbName"

  @"
# FloorManager settings for this PC. Keep this file private.
NODE_ENV=production
APP_PORT=5001
DATABASE_URL=$dbUrl
JWT_SECRET=$jwt
JWT_EXPIRES=8h
PYTHON_PATH=$Python

SMTP_HOST=smtp.gmail.com
SMTP_PORT=587
SMTP_USER=$smtpUser
SMTP_PASS=$smtpPass
SMTP_FROM=$(if ($smtpUser) { "Carpet World Hallam <$smtpUser>" })
"@ | Set-Content -Path $EnvFile -Encoding ascii
  Write-Host "Settings saved to Backened\.env"
} else {
  Step "Keeping existing settings (Backened\.env)"
}

# -- 4. App files -------------------------------------------------------------
Step "Installing backend packages"
Push-Location $Backend
Run npm @('ci', '--no-audit', '--no-fund')
Run npx @('prisma', 'generate')
Step "Setting up database tables"
Run npx @('prisma', 'migrate', 'deploy')

if ($newInstall) {
  Step "Creating the admin login"
  $adminEmail = Read-Host "Admin email (Enter for admin@flooringjunction.com.au)"
  if (-not $adminEmail) { $adminEmail = 'admin@flooringjunction.com.au' }
  do {
    $adminPass = Read-Secret "Admin password (at least 10 characters)"
  } while ($adminPass.Length -lt 10)
  $env:ADMIN_EMAIL = $adminEmail; $env:ADMIN_PASSWORD = $adminPass
  Run node @('scripts/seedAdmin.js')
  Remove-Item Env:ADMIN_PASSWORD
}
Pop-Location

Step "Building the website (a few minutes)"
Push-Location $Frontend
Run npm @('ci', '--no-audit', '--no-fund')
$env:BACKEND_URL = 'http://localhost:5001'
Run npx @('next', 'build')
Pop-Location

# -- 5. Run in the background and start with Windows -------------------------
Step "Starting FloorManager"
if (-not (Get-Command pm2 -ErrorAction SilentlyContinue)) {
  Run npm @('install', '-g', 'pm2')
  Refresh-Path
}
Push-Location $Root
& pm2 delete fm-backend  2>$null | Out-Null
& pm2 delete fm-frontend 2>$null | Out-Null
Run pm2 @('start', 'ecosystem.config.js')
Run pm2 @('save')
Pop-Location

$startBat = Join-Path $PSScriptRoot 'start-server.bat'
schtasks /Create /TN "FloorManager" /TR "`"$startBat`"" /SC ONLOGON /RL LIMITED /F | Out-Null
$backupBat = Join-Path $PSScriptRoot 'backup.bat'
schtasks /Create /TN "FloorManager Backup" /TR "`"$backupBat`" /quiet" /SC DAILY /ST 18:30 /RL LIMITED /F | Out-Null
Write-Host "Starts automatically when this PC logs in; database backup daily at 6:30 pm."

# Desktop shortcut
$desktop = [Environment]::GetFolderPath('Desktop')
@"
[InternetShortcut]
URL=http://localhost:$Port
"@ | Set-Content -Path (Join-Path $desktop 'FloorManager.url') -Encoding ascii

# Let other PCs in the shop open it (needs Administrator; skipped otherwise)
$isAdmin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
if ($isAdmin) {
  netsh advfirewall firewall delete rule name="FloorManager" | Out-Null
  netsh advfirewall firewall add rule name="FloorManager" dir=in action=allow protocol=TCP localport=$Port profile=private,domain | Out-Null
}

$ip = (Get-NetIPAddress -AddressFamily IPv4 -ErrorAction SilentlyContinue |
       Where-Object { $_.IPAddress -notlike '127.*' -and $_.IPAddress -notlike '169.254.*' } |
       Select-Object -First 1).IPAddress

Start-Sleep -Seconds 5
Start-Process "http://localhost:$Port"

Write-Host ""
Write-Host "========================================" -ForegroundColor Green
Write-Host " Done! FloorManager is running."           -ForegroundColor Green
Write-Host "   This PC:    http://localhost:$Port"     -ForegroundColor Green
if ($ip) {
Write-Host "   Other PCs:  http://${ip}:$Port"          -ForegroundColor Green
if (-not $isAdmin) { Write-Host "   (for other PCs, run INSTALL.bat once as Administrator to open the firewall)" -ForegroundColor Yellow }
}
Write-Host ""
Write-Host "   Forgot a password?   RESET-PASSWORD.bat"   -ForegroundColor Green
Write-Host "   Set up / test email: SETUP-EMAIL.bat"      -ForegroundColor Green
Write-Host "========================================" -ForegroundColor Green
