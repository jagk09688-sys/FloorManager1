@echo off
:: Makes FloorManager-install.zip to copy to the client PC.
:: Contains the last commit only: no node_modules, no .env passwords, no local data.
cd /d "%~dp0"
git archive --format=zip -o FloorManager-install.zip HEAD
if errorlevel 1 ( echo FAILED & pause & exit /b 1 )
echo Created FloorManager-install.zip  (commit your changes first - only committed files are included)
pause
