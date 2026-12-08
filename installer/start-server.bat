@echo off
:: Starts FloorManager in the background (run at Windows logon by the installer).
call pm2 resurrect >nul 2>&1
