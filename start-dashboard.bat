@echo off
title ContextBridge Dashboard - keep this window open
cd /d "%~dp0"

where npm >nul 2>nul
if errorlevel 1 (
  echo Node.js is not installed. Get it from https://nodejs.org and run this file again.
  pause
  exit /b 1
)

if not exist "node_modules\vite" (
  echo First run: installing packages. This can take a few minutes...
  call npm install
  if errorlevel 1 (
    echo.
    echo The installation failed. Copy the text above and ask for help.
    pause
    exit /b 1
  )
)

echo Starting the dashboard. Keep this window open while you use it.
call npm --workspace=@contextbridge/dashboard run dev -- --open --strictPort

echo.
echo The dashboard has stopped. If it says "Port 5173 is already in use",
echo it is already running in another window: open http://localhost:5173
pause
