# FloorManager - database + uploaded files backup.
# Saves to <app folder>\backups\ and keeps the last 30. Copy that folder to a
# USB drive or cloud folder (OneDrive/Google Drive) regularly.
param([switch]$quiet)
$ErrorActionPreference = 'Stop'
$Root    = Split-Path -Parent $PSScriptRoot
$Backend = Join-Path $Root 'Backened'
$OutDir  = Join-Path $Root 'backups'
New-Item -ItemType Directory -Force $OutDir | Out-Null

$line = Get-Content (Join-Path $Backend '.env') | Where-Object { $_ -match '^DATABASE_URL=' } | Select-Object -First 1
if (-not $line) { throw 'DATABASE_URL not found in Backened\.env' }
$dbUrl = $line.Substring('DATABASE_URL='.Length).Trim('"')

$pgDump = (Get-Command pg_dump -ErrorAction SilentlyContinue).Source
if (-not $pgDump) {
  $pgDump = (Get-ChildItem 'C:\Program Files\PostgreSQL\*\bin\pg_dump.exe' | Sort-Object FullName -Descending | Select-Object -First 1).FullName
}

$stamp = Get-Date -Format 'yyyy-MM-dd_HHmm'
$sql   = Join-Path $OutDir "floormanager_$stamp.sql"
& $pgDump --dbname=$dbUrl --clean --if-exists --no-owner --file=$sql
if ($LASTEXITCODE -ne 0) { throw 'pg_dump failed' }

$uploads = Join-Path $Backend 'uploads'
if (Test-Path $uploads) {
  Compress-Archive -Path $uploads -DestinationPath (Join-Path $OutDir "uploads_$stamp.zip") -Force
}

# Keep the newest 30 of each
foreach ($pattern in 'floormanager_*.sql', 'uploads_*.zip') {
  Get-ChildItem $OutDir -Filter $pattern | Sort-Object Name -Descending | Select-Object -Skip 30 | Remove-Item -Force
}

if (-not $quiet) { Write-Host "Backup saved: $sql" -ForegroundColor Green }
