@echo off
cd /d "%~dp0"
if not exist ".env" (
  echo ERROR: .env file not found. Copy .env.example to .env and fill it in.
  pause
  exit /b 1
)
echo Starting FloorManager...
docker compose up -d --build
echo.
echo App is running at http://localhost:3000
echo.
pause
