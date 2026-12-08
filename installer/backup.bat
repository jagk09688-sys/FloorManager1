@echo off
:: Backs up the FloorManager database and uploaded files to the "backups" folder.
if /i "%~1"=="/quiet" (
  powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0backup.ps1" -quiet
) else (
  powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0backup.ps1"
  pause
)
