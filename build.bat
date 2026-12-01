@echo off
echo Compiling console app (hospital.exe) and web engine (engine.exe)...
gcc -Wall -Wextra -std=gnu99 -Iinclude src\main.c src\patient.c src\priority_queue.c src\registry.c src\storage.c src\input.c -o hospital.exe
if errorlevel 1 goto fail
gcc -Wall -Wextra -std=gnu99 -Iinclude src\engine.c src\validation.c src\patient.c src\priority_queue.c src\registry.c src\storage.c -o engine.exe
if errorlevel 1 goto fail
echo.
echo Both programs were compiled.
where node >nul 2>nul
if errorlevel 1 goto nonode
echo Checking that this computer lets engine.exe run...
node tests\check_engine.js
if errorlevel 1 goto blocked
echo.
echo Build successful. hospital.exe and engine.exe were built, and engine.exe runs correctly.
pause
exit /b 0
:nonode
echo.
echo Build successful, but Node.js was not found so engine.exe was not checked.
echo Install Node.js (see README.md), then run build.bat again.
pause
exit /b 0
:blocked
echo.
echo Build finished, BUT engine.exe could not be run on this computer. Read the message above.
echo The website will show DEMO MODE until engine.exe can run. See TESTING_ON_WINDOWS.md.
pause
exit /b 2
:fail
echo.
echo BUILD FAILED. See the errors above.
pause
exit /b 1
