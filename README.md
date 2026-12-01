# Hospital Patient Management System Using Priority Queue

Educational demo. Fictional patient data only. NOT a real clinical triage system.

The waiting order is decided by a binary min-heap written in C (src/priority_queue.c).
The website only displays what the C program returns.

## Folder overview
    include/ , src/     C source (heap, registry, file storage, validation, console app, engine)
    server/             Node.js bridge (server.js) + notification module (notifications.js)
    web/                Website (index.html, css/style.css, js/app.js, js/auth.js = login screen)
    tests/              test_pq.c (queue tests), engine_tests.js (14 engine tests), server_tests.js (login + server tests)
    docs/               test cases
    build.bat           compiles hospital.exe (console) and engine.exe (web)
    start_web.bat       starts the website at http://localhost:3000
    build_tests.bat     compiles and runs all tests

## Windows setup (first time)
1. Install GCC: MSYS2 (msys2.org) -> in the "MSYS2 UCRT64" window run
       pacman -S mingw-w64-ucrt-x86_64-gcc
   then add  C:\msys64\ucrt64\bin  to your Windows PATH. Check:  gcc --version
2. Install Node.js LTS (nodejs.org). Check:  node --version
3. Open the project folder, double-click  build.bat   (must end with "Build successful").
4. Double-click  start_web.bat  and keep the window open.
5. Open  http://localhost:3000  - the banner must be GREEN ("Connected to the C priority-queue engine").
   An amber "DEMO MODE" banner means the website is NOT connected to the C program.

## Console version (no website needed)
Run  hospital.exe  from the project folder (it saves patients.txt in the current folder).

## Tests
Double-click build_tests.bat. It runs three groups and prints a SUMMARY. Read TESTING_ON_WINDOWS.md to understand each result,
including "NOT RUN" (which means Windows would not start a compiled program - it is not a code failure).

## Troubleshooting
- "gcc is not recognized"      -> PATH not set (step 1); close and reopen the window.
- "node is not recognized"     -> install Node.js (step 2); reopen the window.
- Banner stays amber           -> read the "Why:" line in the banner and the "C engine check" line in the server window.
- Windows says "An Application Control policy has blocked this file" -> see TESTING_ON_WINDOWS.md (do not turn security off).
- "Port 3000 is already in use" -> close the other server window, or  set PORT=3001  then  node server\server.js
- Data files: patients.txt (patients), notifications.json (notification history), backup_*.txt (backups).

## Known limits (see the project report for the full list)
Demo administrator sign-up/login is included in this updated copy. Online hosting still requires HTTPS and persistent storage; see ADMIN_LOGIN_AND_HOSTING.md. SMS is SIMULATED only - no real message is ever sent.
Use plain English letters for symptoms (accented / non-English characters may not survive the
Windows command line). Saving rewrites the whole file, so keep backups.


## Demo administrator login
See `ADMIN_LOGIN_AND_HOSTING.md` for local sign-up/login steps and important online-hosting limitations.
