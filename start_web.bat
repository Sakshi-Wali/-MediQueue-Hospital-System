@echo off
if not exist engine.exe (
    echo engine.exe not found. Run build.bat first.
    pause
    exit /b 1
)
node server\server.js
pause
