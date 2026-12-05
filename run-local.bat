@echo off
:: Runs FloorManager on this PC without Docker.
::   Website: http://localhost:3001     Backend: http://localhost:5001
:: (Port 3000 is used by another project on this PC.)
cd /d "%~dp0"

if not exist "Backened\.env" (
  echo ERROR: Backened\.env not found. Copy Backened\.env.example to Backened\.env and fill it in.
  pause
  exit /b 1
)

:: Build the website the first time (or delete frontend\.next to force a rebuild)
if not exist "frontend\.next\BUILD_ID" (
  echo Building website, please wait...
  pushd frontend
  call npm run build
  if errorlevel 1 ( echo BUILD FAILED & popd & pause & exit /b 1 )
  popd
)

start "FloorManager backend" cmd /k "cd /d "%~dp0Backened" && node server.js"
start "FloorManager website" cmd /k "cd /d "%~dp0frontend" && node_modules\.bin\next start -p 3001"

echo Starting... the browser will open in a few seconds.
timeout /t 6 >nul
start "" http://localhost:3001
