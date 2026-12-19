@echo off
setlocal
cd /d "%~dp0"
if not exist ".venv\Scripts\python.exe" (
    py -3.12 -m venv .venv || goto failed
)
".venv\Scripts\python.exe" -c "import backend.main" >nul 2>nul
if errorlevel 1 (
    ".venv\Scripts\python.exe" -m pip install -r backend\requirements.txt || goto failed
)
pushd frontend
if not exist "node_modules\.bin\vite.cmd" call npm ci || goto failed
call npm run build || goto failed
popd
for /f %%p in ('.venv\Scripts\python.exe -c "import secrets; print(secrets.token_urlsafe(18))"') do set "ADMIN_PASSWORD=%%p"
echo.
echo http://127.0.0.1:8000
echo Mot de passe temporaire pour cette session locale : %ADMIN_PASSWORD%
echo Ctrl+C pour arreter.
".venv\Scripts\python.exe" -m uvicorn backend.main:app --host 127.0.0.1 --port 8000 --workers 1
exit /b %errorlevel%
:failed
echo Verifiez Python 3.12, Node.js 24 et votre connexion Internet.
pause
exit /b 1
