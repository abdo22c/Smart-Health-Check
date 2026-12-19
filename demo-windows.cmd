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
".venv\Scripts\python.exe" -m backend.local_demo
exit /b %errorlevel%
:failed
echo Verifiez Python 3.12, Node.js 24 et votre connexion Internet.
pause
exit /b 1
