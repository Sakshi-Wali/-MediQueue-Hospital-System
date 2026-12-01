# Stage 5 test cases

## A. Automated (C engine)  -  run:  node tests\engine_tests.js   (after build.bat)
| ID | Feature | What it checks | Expected |
|----|---------|----------------|----------|
| T01 | Automatic ID | register 3 patients | IDs 1,2,3 shown as P001, P002, P003 |
| T02 | Date/time | register 1 patient | regDate = YYYY-MM-DD, regTime = HH:MM:SS |
| T03 | Order, ahead, wait | Normal, Urgent, Emergency, Normal | queue = ID 3,2,1,4; ID 4 has 3 ahead and ~30 min wait |
| T04 | First come first served | 5 Normal patients | queue = 1,2,3,4,5 |
| T05 | Validation | bad name / age 121 / phone "12ab" / priority "High" / empty or "\|" symptoms | every one rejected, 0 patients saved |
| T06 | Duplicate ID | file with ID 1 twice + a garbage line | 1 patient loaded, 2 lines skipped, safety copy made, next ID = 2, no duplicate IDs saved |
| T07 | Search | P002, 2, "RAO", "zzz" | [2], [2], [1], [] |
| T08 | Call / complete rules | empty queue; complete while waiting; complete twice | each refused; normal flow works |
| T09 | Smarter wait estimate | 3 completed consultations of 15 min each | estimate uses 15 min ("measured"); 3rd waiting patient = 30 min |
| T10 | Daily report | patients on two dates | per-date counts, priorities, completed, average wait (120 s and 300 s) |
| T11 | CSV filters | date / status / priority combinations, quote in symptoms | correct row counts; quotes escaped as "" |
| T12 | Backup + restore | backup, add patient, restore | back to 2 patients, queue order rebuilt, safety copy has 3, next ID continues |
| T13 | Restore safety | "../x", "patients.txt", missing file, damaged file, duplicate-ID backup | all refused, data unchanged |
| T14 | Empty system | no data | queue [], daily [], average wait null |

## B. Manual (browser)  -  start the server first, banner must be green
| ID | Feature | Steps | Expected |
|----|---------|-------|----------|
| M01 | Auto ID + time | Register Patient page | "Patient ID: P00x (assigned automatically)"; after submit the success card shows ID, priority, position |
| M02 | Validation | Submit empty form; then age 200; then phone "abc" | red messages under each field; nothing registered |
| M03 | Ahead / wait | Add demo patients; open Patient Queue | Ahead and Est. wait columns; first patient = 0 ahead |
| M04 | Search | Patient Records: type "rao", then "P003" | matching rows only |
| M05 | Filters + dates | Choose Priority = Emergency; set From/To; click Today; Clear filters | table narrows each time; Clear shows everything |
| M06 | Confirmation | Queue Management: Call Next, then Mark complete | dialog asks to confirm; Cancel changes nothing; Yes completes |
| M07 | Charts | Dashboard | status bars, 7-day stacked columns, wait-time bars update after actions |
| M08 | Daily report | Reports: click a date | "Report for <date>" with counts and patient list |
| M09 | CSV | Records: set a status filter, click "Export CSV (current filters)"; open in Excel | only matching rows |
| M10 | Backup/restore | Create backup; register a patient; click Restore on the backup and confirm | patient count returns to the backup's number; a "Safety copy" row appears |
| M11 | Mobile | Browser dev tools (F12) -> phone size, or open on a phone on the same Wi-Fi is NOT possible (server is local-only) | menu button opens sidebar; tables become cards; no sideways scrolling |
| M12 | Duplicate protection (visual) | Edit patients.txt: copy one line so an ID appears twice; restart server | green banner shows a warning that lines were ignored; your original is saved as backup_..._pre-repair.txt after your next change |
