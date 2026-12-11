@echo off
rem Da lanciare dopo aver estratto uno zip del progetto: installa le dipendenze e fa la build.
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
node -e "process.exit(Number(process.versions.node.split('.')[0]) >= 20 ? 0 : 1)"
if errorlevel 1 (
  echo Serve Node.js 20 o successivo: aggiornalo da https://nodejs.org e rilancia.
  goto fine
)

rem npm ci non puo' sostituire file in uso: se l'app locale e' accesa la fermo
node comandi\lib\locale.mjs ferma-app
if errorlevel 1 goto fine

echo.
echo [1/3] Dipendenze del server...
call npm ci --no-fund --no-audit
if errorlevel 1 goto fine
echo.
echo [2/3] Dipendenze del frontend...
call npm ci --prefix web --no-fund --no-audit
if errorlevel 1 goto fine
echo.
echo [3/3] Build del frontend...
call npm run build
if errorlevel 1 goto fine

echo.
echo Progetto pronto.
set "ERR=0"

:fine
if not "%ERR%"=="0" echo. & echo Operazione non riuscita: leggi i messaggi qui sopra.
if defined PAUSA pause
exit /b %ERR%
