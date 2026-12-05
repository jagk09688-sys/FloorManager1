@echo off
cd /d "%~dp0"
if not exist ".env" (
  echo ERROR: .env file not found. Copy .env.example to .env and fill it in.
  pause
  exit /b 1
)
echo Rebuilding FloorManager (this takes a few minutes)...
docker compose down
docker compose build --no-cache
docker compose up -d
echo.
echo Done. App is running at http://localhost:3000
echo.
pause
