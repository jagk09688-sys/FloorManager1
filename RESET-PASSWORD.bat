@echo off
:: Set a new password for a FloorManager login (e.g. a forgotten admin password).
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0installer\reset-password.ps1"
pause
