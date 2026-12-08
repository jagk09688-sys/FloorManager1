@echo off
:: FloorManager installer / updater for Windows.
:: First time: installs everything and asks a few questions.
:: Later: run it again after copying in a new version to update (data is kept).
:: Right-click > "Run as administrator" so other PCs in the shop can connect.
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0installer\install.ps1"
pause
