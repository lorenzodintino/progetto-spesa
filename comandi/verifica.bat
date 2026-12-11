@echo off
rem Controlla che il progetto sia a posto prima di caricarlo: lint, controllo dei tipi, test e build.
rem Non serve Docker: i test del server usano PGlite (Postgres in memoria), come la CI di GitHub.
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

echo === Preparazione del progetto ===
call "%~dp0monta-progetto.bat"
if errorlevel 1 goto fine

echo.
echo === Controlli ===
node comandi\lib\locale.mjs verifica
if errorlevel 1 goto fine
set "ERR=0"

:fine
if defined PAUSA pause
exit /b %ERR%
