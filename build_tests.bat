@echo off
echo ===== 1. Server, Admin Login and Create Account tests (need only Node.js) =====
node tests\server_tests.js
set R1=%errorlevel%
echo.
echo ===== 2. C engine tests (start engine.exe) =====
node tests\engine_tests.js
set R2=%errorlevel%
echo.
echo ===== 3. Priority queue unit test (starts test_pq.exe) =====
gcc -Wall -Wextra -std=c99 -Iinclude src\patient.c src\priority_queue.c tests\test_pq.c -o test_pq.exe
if errorlevel 1 goto pqfail
node tests\run_native.js test_pq.exe
set R3=%errorlevel%
goto summary
:pqfail
echo test_pq.exe could not be compiled. See the errors above.
set R3=1
:summary
echo.
echo ======================== SUMMARY ========================
if "%R1%"=="0" echo 1. Server and login tests : PASSED
if not "%R1%"=="0" echo 1. Server and login tests : FAILED - see FAIL lines above
if "%R2%"=="0" echo 2. C engine tests         : PASSED
if "%R2%"=="2" echo 2. C engine tests         : NOT RUN - this computer would not start engine.exe
if not "%R2%"=="0" if not "%R2%"=="2" echo 2. C engine tests         : FAILED - see above
if "%R3%"=="0" echo 3. Queue unit test        : PASSED
if "%R3%"=="2" echo 3. Queue unit test        : NOT RUN - this computer would not start test_pq.exe
if not "%R3%"=="0" if not "%R3%"=="2" echo 3. Queue unit test        : FAILED - see above
echo =========================================================
echo "NOT RUN" is not a code failure. See TESTING_ON_WINDOWS.md.
pause
