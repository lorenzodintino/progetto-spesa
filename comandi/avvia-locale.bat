@echo off
rem Avvia il progetto in locale: database Postgres in Docker, dipendenze e build, app in background.
setlocal
cd /d "%~dp0.."
set "PAUSA="
echo %cmdcmdline% | "%SystemRoot%\System32\find.exe" /i "%~nx0" >nul && set "PAUSA=1"
set "ERR=1"

where node >nul 2>nul
if errorlevel 1 (
  echo Node.js non trovato: installalo da https://nodejs.org ^(versione 20 o successiva^) e rilancia.
  goto fine
)

echo === Database ===
node comandi\lib\locale.mjs db
if errorlevel 1 goto fine

echo.
echo === Preparazione del progetto ===
call "%~dp0monta-progetto.bat"
if errorlevel 1 goto fine

echo.
echo === Avvio ===
node comandi\lib\locale.mjs app
if errorlevel 1 goto fine
set "ERR=0"

:fine
if defined PAUSA pause
exit /b %ERR%
