@echo off
rem Batto launcher - double-click to start.
rem   Batto.cmd              start Batto (installs dependencies on first run)
rem   Batto.cmd --demo       start with a simulated battery cycle
rem Any extra arguments are passed straight to the app.
setlocal
cd /d "%~dp0"

if not exist "node_modules\electron\dist\electron.exe" (
  where npm >nul 2>nul
  if errorlevel 1 (
    echo Node.js is required for the first run. Install it from https://nodejs.org/ and run this again.
    pause
    exit /b 1
  )
  echo First run: installing dependencies, this takes a minute...
  call npm install
  if errorlevel 1 (
    echo.
    echo npm install failed - see the messages above.
    pause
    exit /b 1
  )
)

rem Launch Electron directly so no console window stays open behind the widget.
start "" "%~dp0node_modules\electron\dist\electron.exe" "%~dp0." %*
endlocal
