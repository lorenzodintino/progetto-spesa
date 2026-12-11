@echo off
rem Crea backup\spesa-<data>_<ora>.zip con tutto il progetto, tranne le cartelle che si rigenerano
rem (node_modules, web\dist) e quelle locali (backup, .locale). Include .git e .env.
setlocal
cd /d "%~dp0.."
set "PAUSA="
echo %cmdcmdline% | "%SystemRoot%\System32\find.exe" /i "%~nx0" >nul && set "PAUSA=1"
set "ERR=1"

for /f "usebackq delims=" %%t in (`powershell -NoProfile -Command "Get-Date -Format yyyy-MM-dd_HH-mm"`) do set "ORA=%%t"
if not exist backup mkdir backup
set "ZIP=backup\spesa-%ORA%.zip"
if exist "%ZIP%" del "%ZIP%"

echo Creo %ZIP% ...
"%SystemRoot%\System32\tar.exe" -a -c -f "%ZIP%" --exclude=node_modules --exclude=backup --exclude=.locale --exclude=web/dist --exclude=*.log *
if errorlevel 1 (
  echo ERRORE: zip non riuscito.
  goto fine
)
for %%f in ("%ZIP%") do echo Fatto: %%~ff  (%%~zf byte)
set "ERR=0"

:fine
if defined PAUSA pause
exit /b %ERR%
