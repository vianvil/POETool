@echo off
setlocal
title Exile Ledger updater
cd /d "%~dp0"
rem Copies a newer version over this folder: from exile-ledger-app.zip in your Downloads folder,
rem or from the GitHub repo in update.json. Your progress and the installed Electron are kept.
where node >nul 2>nul || (echo Node.js is not installed. Get it from https://nodejs.org & pause & exit /b 1)
tasklist /fi "imagename eq electron.exe" 2>nul | find /i "electron.exe" >nul && (
  echo Close Exile Ledger first, then run this again.
  pause
  exit /b 1
)
node updater.js
set "CODE=%ERRORLEVEL%"
echo.
if "%CODE%"=="0" (
  echo Starting the updated app...
  call "%~dp0start.bat"
  exit /b
)
pause
