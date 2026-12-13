@echo off
cd /d "%~dp0"
if not exist .venv\Scripts\python.exe py -m venv .venv
if errorlevel 1 goto fallo
if not exist .venv\instalado (
 .venv\Scripts\python.exe -m pip install -r requirements.txt
 if errorlevel 1 goto fallo
 echo ok>.venv\instalado
)
.venv\Scripts\python.exe setup_local.py
if errorlevel 1 goto fallo
start "" /b powershell -NoProfile -Command "for($i=0;$i -lt 45;$i++){try{Invoke-WebRequest http://127.0.0.1:8017/health -UseBasicParsing -TimeoutSec 1 | Out-Null; Start-Process http://127.0.0.1:8017; break}catch{Start-Sleep 1}}"
.venv\Scripts\python.exe -m uvicorn app:app --host 127.0.0.1 --port 8017
:fallo
pause
