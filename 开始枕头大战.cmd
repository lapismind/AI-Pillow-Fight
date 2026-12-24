@echo off
setlocal
cd /d "%~dp0"
where node >nul 2>nul
if not errorlevel 1 goto nodeplay
where py >nul 2>nul
if not errorlevel 1 goto pyplay
where python >nul 2>nul
if not errorlevel 1 goto pythonplay
echo Install Node.js 20+ or Python 3, then open this file again.
pause
exit /b 1
:nodeplay
node "%~dp0start.mjs" %*
goto finished
:pyplay
py -3 "%~dp0start.py" %*
goto finished
:pythonplay
python "%~dp0start.py" %*
:finished
if errorlevel 1 pause
