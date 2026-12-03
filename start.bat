@echo off
setlocal EnableExtensions
title Exile Ledger launcher
cd /d "%~dp0"

rem Usage: start.bat          normal start
rem        start.bat debug    also opens developer tools
rem        start.bat safe     no transparency or graphics acceleration

set "LOG=%~dp0exile-ledger-debug.txt"
set "EL_LOG=%~dp0exile-ledger-app-log.txt"
set "ELECTRON_RUN_AS_NODE="
set "EXTRA="
if /i "%~1"=="debug" set "EXTRA=--debug"
if /i "%~1"=="safe" set "EXTRA=--safe"

echo Exile Ledger launcher %DATE% %TIME% > "%LOG%"
echo Folder: %CD%>> "%LOG%"
echo. > "%EL_LOG%"
echo ==============================================
echo  Exile Ledger
echo  Keep this window open. It reports problems.
echo ==============================================
echo.

rem ---- 1. was the zip extracted? ----
if exist "package.json" goto have_files
echo [PROBLEM] package.json is not next to start.bat.
echo Most likely start.bat was opened from inside the zip without extracting it.
echo Fix: right-click exile-ledger-app.zip, choose Extract All, open the extracted
echo folder and run start.bat from there.
echo [PROBLEM] package.json missing>> "%LOG%"
goto fail
:have_files
if exist "src\index.html" goto have_src
echo [PROBLEM] The src folder is missing. Extract the whole zip again.
echo [PROBLEM] src\index.html missing>> "%LOG%"
goto fail
:have_src

rem ---- 2. Node.js ----
where node >nul 2>nul
if not errorlevel 1 goto have_node
echo [PROBLEM] Node.js is not installed, or Windows can't find it.
echo Fix: install the LTS version from https://nodejs.org
echo If you just installed it, restart your PC so Windows picks it up.
echo [PROBLEM] node not on PATH>> "%LOG%"
goto fail
:have_node
for /f "delims=" %%v in ('node -v') do set "NODEV=%%v"
echo Node.js %NODEV% found.
echo Node %NODEV%>> "%LOG%"
node -e "process.exit(parseInt(process.versions.node,10)>=18?0:1)"
if not errorlevel 1 goto node_ok
echo [PROBLEM] Node.js %NODEV% is too old. Install the LTS version from https://nodejs.org
goto fail
:node_ok

rem ---- 3. install packages, first run or after an update that needs them ----
if exist ".needs-install" goto need_install
if exist "node_modules\electron\dist\electron.exe" goto have_electron
goto check_pkg
:need_install
echo An update needs new packages. Installing...
del ".needs-install" >nul 2>&1
set "ELECTRON_SKIP_BINARY_DOWNLOAD=1"
call npm install --no-audit --no-fund >> "%LOG%" 2>&1
set "ELECTRON_SKIP_BINARY_DOWNLOAD="
goto get_runtime
:check_pkg
if exist "node_modules\electron\package.json" goto get_runtime
echo Installing for the first run. This takes a minute or two...
echo --- npm install --->> "%LOG%"
rem Electron's own downloader is skipped; get-electron.js does it with clearer errors
set "ELECTRON_SKIP_BINARY_DOWNLOAD=1"
call npm install --no-audit --no-fund >> "%LOG%" 2>&1
set "NPMCODE=%ERRORLEVEL%"
set "ELECTRON_SKIP_BINARY_DOWNLOAD="
if not "%NPMCODE%"=="0" (
  echo [PROBLEM] npm install failed. The details are below.
  goto fail
)
:get_runtime
echo.
echo Getting the Electron runtime, about 110 MB...
echo --- node get-electron.js --->> "%LOG%"
node "get-electron.js"
set "GETCODE=%ERRORLEVEL%"
echo get-electron exit code %GETCODE%>> "%LOG%"
if exist "node_modules\electron\dist\electron.exe" goto have_electron
echo.
echo [PROBLEM] The Electron runtime is still missing. The reason is printed above.
goto fail
:have_electron

rem ---- 4. is an old copy still running? ----
tasklist /fi "imagename eq electron.exe" 2>nul | find /i "electron.exe" >nul
if errorlevel 1 goto start_app
echo An electron.exe is already running. It may be an earlier Exile Ledger
echo that didn't show a window.
choice /c YN /m "Close it and start fresh"
if errorlevel 2 goto start_app
taskkill /im electron.exe /f >nul 2>&1
timeout /t 1 /nobreak >nul

:start_app
echo Starting Exile Ledger %EXTRA%...
echo The overlay appears in the top right corner of your main screen.
echo Closing the overlay ends this window too.
echo.
echo --- app start %EXTRA% --->> "%LOG%"
"node_modules\electron\dist\electron.exe" . %EXTRA%
set "CODE=%ERRORLEVEL%"
echo Exit code %CODE%>> "%LOG%"
if "%CODE%"=="0" goto clean_exit

echo.
echo [PROBLEM] Exile Ledger stopped with error code %CODE%.
if /i "%EXTRA%"=="--safe" goto fail
echo Trying again in safe mode, with no transparency or graphics acceleration...
echo --- app start --safe --->> "%LOG%"
"node_modules\electron\dist\electron.exe" . --safe
set "CODE=%ERRORLEVEL%"
echo Exit code %CODE% in safe mode>> "%LOG%"
if "%CODE%"=="0" (
  echo Safe mode worked. Next time, run start-safe.bat.
  goto clean_exit
)
goto fail

:clean_exit
findstr /c:"ERROR" "%EL_LOG%" >nul 2>&1
if errorlevel 1 exit /b 0
echo.
echo Exile Ledger closed, but it logged errors:
goto show_logs

:fail
echo.
:show_logs
echo ---------------- launcher log: last lines ----------------
powershell -NoProfile -Command "Get-Content -Tail 20 -LiteralPath $env:LOG" 2>nul
echo ---------------- app log: last lines ----------------
powershell -NoProfile -Command "if (Test-Path -LiteralPath $env:EL_LOG) { Get-Content -Tail 25 -LiteralPath $env:EL_LOG }" 2>nul
echo ----------------------------------------------------------
echo Full details are in these two files in this folder:
echo   exile-ledger-debug.txt
echo   exile-ledger-app-log.txt
echo Send them to Claude, or paste what's above.
echo.
pause
exit /b 1
