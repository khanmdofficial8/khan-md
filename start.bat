@echo off
TITLE KHAN MD BOT — POWERED BY MOAZZAM
color 0b
echo ===================================================
echo     KHAN MD BOT — WHATSAPP MULTI-DEVICE
echo     Developer: MOAZZAM
echo ===================================================
echo.
cd /d "%~dp0"

:loop
echo [%date% %time%] Starting KHAN MD BOT...
node index.js
set EXITCODE=%errorlevel%
echo.
if "%EXITCODE%"=="3" (
  echo Another KHAN MD instance is already running. This window will close.
  timeout /t 5 /nobreak >nul
  exit /b 3
)
echo [%date% %time%] Bot process stopped or restarted. Restarting in 5 seconds...
timeout /t 5 /nobreak >nul
goto loop
