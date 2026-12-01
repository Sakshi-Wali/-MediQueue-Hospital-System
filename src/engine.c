/* engine.c - command-line front door to the C priority queue.
   Every run: load patients.txt -> do ONE command -> save -> print JSON.
   The web server starts this program; all queue logic stays in C.        */
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include "registry.h"
#include "storage.h"
#include "validation.h"

#define DEFAULT_MINUTES_PER_PATIENT 10   /* used until 3 consultations have been measured */
static int minutesPerPatient = DEFAULT_MINUTES_PER_PATIENT;
static int consultSamples = 0;
static int skippedLines = 0;

static PriorityQueue   pq;
static PatientRegistry reg;
static const char     *dataFile;

static void jstr(const char *s) {            /* print a safely escaped JSON string */
    putchar('"');
    for (; *s; s++) {
        unsigned char c = (unsigned char)*s;
        if (c == '"' || c == '\\') { putchar('\\'); putchar(c); }
        else if (c < 0x20) printf("\\u%04x", c);
        else putchar(c);
    }
    putchar('"');
}

static void fail(const char *msg) {
    printf("{\"ok\":false,\"error\":"); jstr(msg); printf("}\n");
}

static void printPatient(const Patient *p, int pos) {
    char id[12];
    formatPatientId(p->id, id);
    printf("{\"id\":%d,\"displayId\":\"%s\",\"name\":", p->id, id); jstr(p->name);
    printf(",\"age\":%d,\"gender\":", p->age);     jstr(p->gender);
    printf(",\"symptoms\":");                      jstr(p->symptoms);
    printf(",\"phone\":");                         jstr(p->phone);
    printf(",\"priority\":\"%s\",\"priorityRank\":%d,\"status\":\"%s\"",
           priorityToText(p->priority), (int)p->priority, statusToText(p->status));
    printf(",\"regDate\":\"%s\",\"regTime\":\"%s\"", p->regDate, p->regTime);
    printf(",\"registeredAt\":%.0f,\"calledAt\":%.0f,\"completedAt\":%.0f,\"arrivalSeq\":%ld",
           (double)p->registeredAt, (double)p->calledAt, (double)p->completedAt, p->arrivalSeq);
    printf(",\"archived\":%d,\"queuePosition\":%d,\"patientsAhead\":%d,\"estimatedWaitMin\":%d}",
       p->archived, pos, pos > 0 ? pos - 1 : 0,
       pos > 0 ? (pos - 1) * minutesPerPatient : 0);
}

static int save(void) {
    if (savePatientRecords(&reg, dataFile)) return 1;
    fail("Could not save the patient file.");
    return 0;
}

static void cmdPing(void) {
    printf("{\"ok\":true,\"engine\":\"C binary min-heap priority queue\",\"version\":\"1.0\"}\n");
}

static void cmdState(void) {
    Patient *list;
    int n = snapshotQueue(&pq, &list);           /* queue in serving order, from the C heap */
    if (n < 0) { fail("Out of memory."); return; }
    int byPri[4] = {0}, waitPri[4] = {0}, byStatus[3] = {0}, waitCnt = 0;
    int activeTotal = 0;
    double waitSum = 0;
    for (int i = 0; i < reg.count; i++) {
        const Patient *p = &reg.items[i];
        if (p->archived) continue;
        activeTotal++;
        byPri[p->priority]++; 
        byStatus[p->status]++;
        if (p->status == STATUS_WAITING) waitPri[p->priority]++;
        if (p->calledAt > 0) { waitSum += difftime(p->calledAt, p->registeredAt); waitCnt++; }
    }
    printf("{\"ok\":true,\"engine\":\"C binary min-heap priority queue\",\"nextId\":%d,", reg.nextId);
    printf("\"stats\":{\"total\":%d,\"waiting\":%d,\"inProgress\":%d,\"completed\":%d,",
          activeTotal, byStatus[0], byStatus[1], byStatus[2]);
    printf("\"byPriority\":{\"emergency\":%d,\"urgent\":%d,\"normal\":%d},", byPri[1], byPri[2], byPri[3]);
    printf("\"waitingByPriority\":{\"emergency\":%d,\"urgent\":%d,\"normal\":%d},", waitPri[1], waitPri[2], waitPri[3]);
    if (waitCnt) printf("\"avgWaitSeconds\":%.0f,", waitSum / waitCnt);
    else         printf("\"avgWaitSeconds\":null,");
    printf("\"avgConsultMinutes\":%d,\"consultSource\":\"%s\",\"consultSamples\":%d,\"skippedLines\":%d},",
           minutesPerPatient, consultSamples >= 3 ? "measured" : "default", consultSamples, skippedLines);

    printf("\"queue\":[");
    for (int i = 0; i < n; i++) printf("%s%d", i ? "," : "", list[i].id);
    printf("],\"patients\":[");
    for (int i = 0; i < reg.count; i++) {
        const Patient *p = &reg.items[i];
        int pos = 0;
        for (int j = 0; j < n && p->status == STATUS_WAITING; j++)
            if (list[j].id == p->id) pos = list[j].queuePosition;
        if (i) putchar(',');
        printPatient(p, pos);
    }
    printf("],\"daily\":[");
    static char dates[366][11];
    static int dn[366], dp[366][4], ds[366][3], dwn[366];
    static double dws[366];
    int nd = 0;
    for (int i = 0; i < reg.count; i++) {
        const Patient *p = &reg.items[i];
        if (p->archived) continue;
        int k = 0;
        while (k < nd && strcmp(dates[k], p->regDate) != 0) k++;
        if (k == nd && nd < 366) strcpy(dates[nd++], p->regDate);
        if (k < nd) {
            dn[k]++; dp[k][p->priority]++; ds[k][p->status]++;
            if (p->calledAt > 0) { dws[k] += difftime(p->calledAt, p->registeredAt); dwn[k]++; }
        }
    }
    for (int k = 0; k < nd; k++) {
        printf("%s{\"date\":\"%s\",\"count\":%d,\"registered\":%d,\"emergency\":%d,\"urgent\":%d,\"normal\":%d,"
               "\"waiting\":%d,\"inProgress\":%d,\"completed\":%d,",
               k ? "," : "", dates[k], dn[k], dn[k], dp[k][1], dp[k][2], dp[k][3], ds[k][0], ds[k][1], ds[k][2]);
        if (dwn[k]) printf("\"avgWaitSeconds\":%.0f}", dws[k] / dwn[k]);
        else        printf("\"avgWaitSeconds\":null}");
    }
    printf("]}\n");
    free(list);
}

static void cmdRegister(int argc, char **argv) {
    /* register <name> <age> <gender> <symptoms> <phone> <priority> */
    if (argc < 8) { fail("Missing fields."); return; }
    char gender[10], phone[15];
    int age; Priority pr; Patient p;
    if (!isValidName(argv[2]))              { fail("Name must be 2-49 characters: letters, spaces, . - ' only."); return; }
    if (!parseIntStrict(argv[3], 0, 120, &age)) { fail("Age must be a whole number from 0 to 120."); return; }
    if (!normalizeGender(argv[4], gender))  { fail("Gender must be M, F, O or empty."); return; }
    if (!isValidSymptoms(argv[5]))          { fail("Symptoms are required (max 99 characters, no | character)."); return; }
    if (!normalizePhone(argv[6], phone))    { fail("Phone must be 7-14 digits (optional leading +)."); return; }
    if (!parsePriorityText(argv[7], &pr))   { fail("Priority must be Emergency, Urgent or Normal."); return; }
    if (!registerPatient(&reg, &pq, argv[2], age, gender, argv[5], phone, pr, &p)) { fail("Could not register the patient."); return; }
    if (!save()) return;
    printf("{\"ok\":true,\"patient\":"); printPatient(&p, p.queuePosition); printf("}\n");
}

static void cmdCallNext(void) {
    Patient p;
    if (!callNextPatientAndUpdate(&reg, &pq, &p)) { fail("The waiting queue is empty. No patient to call."); return; }
    if (!save()) return;
    printf("{\"ok\":true,\"patient\":"); printPatient(&p, 0); printf("}\n");
}

static void cmdComplete(char *text) {
    int id;
    if (!parsePatientId(text, &id)) { fail("Invalid patient ID."); return; }
    int rc = markConsultationComplete(&reg, id);
    if (rc == 0)  { fail("No patient with that ID."); return; }
    if (rc == -1) { fail("That patient is not in consultation, so it cannot be completed."); return; }
    if (!save()) return;
    printf("{\"ok\":true,\"patient\":"); printPatient(&reg.items[findIndexById(&reg, id)], 0); printf("}\n");
}

static void cmdSearch(char *text) {
    int *hits = malloc((reg.count > 0 ? reg.count : 1) * sizeof(int)), n = 0, id;
    if (!hits) { fail("Out of memory."); return; }
    if (parsePatientId(text, &id)) {                 /* "P003" or "3" -> search by ID */
        int idx = findIndexById(&reg, id);
        if (idx >= 0) hits[n++] = idx;
    } else {
        n = searchByName(&reg, text, hits);          /* otherwise search by name */
    }
    printf("{\"ok\":true,\"ids\":[");
    for (int i = 0; i < n; i++) printf("%s%d", i ? "," : "", reg.items[hits[i]].id);
    printf("]}\n");
    free(hits);
}

static void csvTime(time_t t) {
    if (t == 0) return;
    char buf[24];
    strftime(buf, sizeof buf, "%Y-%m-%d %H:%M:%S", localtime(&t));
    printf("%s", buf);
}

static void csvText(const char *s) {
    putchar('"');
    for (; *s; s++) { if (*s == '"') putchar('"'); putchar(*s); }
    putchar('"');
}

static int inRange(const Patient *p, const char *from, const char *to, const char *status, const char *prio) {
    if (from[0] && strcmp(p->regDate, from) < 0) return 0;      /* dates are YYYY-MM-DD, so text order = date order */
    if (to[0]   && strcmp(p->regDate, to) > 0)   return 0;
    if (status[0] && !equalsIgnoreCase(statusToText(p->status), status)) return 0;
    if (prio[0]   && !equalsIgnoreCase(priorityToText(p->priority), prio)) return 0;
    return 1;
}

static void cmdCsv(const char *from, const char *to, const char *status, const char *prio) {
    printf("PatientID,Name,Age,Gender,Symptoms,Phone,Priority,Status,RegisteredDate,RegisteredTime,CalledAt,CompletedAt\n");
    for (int i = 0; i < reg.count; i++) {
        const Patient *p = &reg.items[i];
        if (!inRange(p, from, to, status, prio)) continue;
        char id[12]; formatPatientId(p->id, id);
        printf("%s,", id); csvText(p->name); printf(",%d,", p->age); csvText(p->gender); putchar(',');
        csvText(p->symptoms); putchar(','); csvText(p->phone);
        printf(",%s,%s,%s,%s,", priorityToText(p->priority), statusToText(p->status), p->regDate, p->regTime);
        csvTime(p->calledAt); putchar(','); csvTime(p->completedAt); putchar('\n');
    }
}

/* Only backup_YYYYMMDD_HHMMSS[_pre-restore|_pre-repair].txt is allowed - no paths, no tricks. */
static int isBackupName(const char *n) {
    if (strncmp(n, "backup_", 7) != 0) return 0;
    const char *p = n + 7;
    for (int i = 0; i < 15; i++, p++)
        if (i == 8 ? *p != '_' : (*p < '0' || *p > '9')) return 0;
    return strcmp(p, ".txt") == 0 || strcmp(p, "_pre-restore.txt") == 0 || strcmp(p, "_pre-repair.txt") == 0;
}

static void cmdRestore(const char *name) {
    char err[200], safety[100];
    int n = 0;
    if (!isBackupName(name)) { fail("Invalid backup file name."); return; }
    if (!restorePatientRecords(name, dataFile, safety, sizeof safety, &n, err, sizeof err)) { fail(err); return; }
    printf("{\"ok\":true,\"records\":%d,\"safetyBackup\":", n); jstr(safety); printf("}\n");
}

/* Measure the real average consultation length once 3+ consultations are completed. */
static void computeConsultMinutes(void) {
    double sum = 0;
    for (int i = 0; i < reg.count; i++) {
        const Patient *p = &reg.items[i];
        if (p->status == STATUS_COMPLETED && p->calledAt > 0 && p->completedAt >= p->calledAt) {
            sum += difftime(p->completedAt, p->calledAt); consultSamples++;
        }
    }
    if (consultSamples >= 3) {
        int m = (int)(sum / consultSamples / 60.0 + 0.5);
        minutesPerPatient = m < 1 ? 1 : (m > 60 ? 60 : m);
    }
}

int main(int argc, char **argv) {
    if (argc < 2) { fail("No command given."); return 1; }
    if (strcmp(argv[1], "ping") == 0) { cmdPing(); return 0; }

    dataFile = getenv("HOSPITAL_DATA_FILE");
    if (!dataFile || !*dataFile) dataFile = "patients.txt";
    if (!initQueue(&pq) || !initRegistry(&reg)) { fail("Out of memory."); return 1; }
    loadPatientRecordsEx(&reg, &pq, dataFile, &skippedLines);   /* rebuilds the heap from the file */
    computeConsultMinutes();

    const char *c = argv[1];
    if (skippedLines > 0 && (strcmp(c, "register") == 0 || strcmp(c, "call-next") == 0 ||
                             strcmp(c, "complete") == 0 || strcmp(c, "archive") == 0 ||
                             strcmp(c, "sample") == 0)) {
        char keep[80];                                /* about to re-save: keep the original file first */
        backupPatientRecordsAs(dataFile, "_pre-repair", keep, sizeof keep);
    }
    if      (strcmp(c, "state") == 0)     cmdState();
    else if (strcmp(c, "register") == 0)  cmdRegister(argc, argv);
    else if (strcmp(c, "call-next") == 0) cmdCallNext();
    else if (strcmp(c, "complete") == 0 && argc > 2) cmdComplete(argv[2]);
    else if (strcmp(c, "archive") == 0 && argc > 2) cmdArchive(argv[2]);
    else if (strcmp(c, "search") == 0 && argc > 2) cmdSearch(argv[2]);
    static void cmdArchive(char *text) {
    int id;
    if (!parsePatientId(text, &id)) {
        fail("Invalid patient ID.");
        return;
    }

    int idx = findIndexById(&reg, id);
    if (idx < 0) {
        fail("No patient with that ID.");
        return;
    }

    Patient *p = &reg.items[idx];

    if (p->status != STATUS_COMPLETED) {
        fail("Only completed patients can be archived.");
        return;
    }

    if (p->archived) {
        fail("Patient is already archived.");
        return;
    }

    p->archived = 1;

    if (!save()) {
        p->archived = 0;
        return;
    }

    printf("{\"ok\":true,\"patient\":");
    printPatient(p, 0);
    printf("}\n");
}


where should i apply this
    else if (strcmp(c, "search") == 0 && argc > 2)   cmdSearch(argv[2]);
    else if (strcmp(c, "csv") == 0)       cmdCsv(argc > 2 ? argv[2] : "", argc > 3 ? argv[3] : "",
                                                 argc > 4 ? argv[4] : "", argc > 5 ? argv[5] : "");
    else if (strcmp(c, "restore") == 0 && argc > 2) cmdRestore(argv[2]);
    else if (strcmp(c, "sample") == 0) {
        loadSampleData(&reg, &pq);
        if (save()) printf("{\"ok\":true,\"message\":\"6 fictional demo patients added.\"}\n");
    } else if (strcmp(c, "backup") == 0) {
        char name[64];
        if (backupPatientRecords(dataFile, name, sizeof name)) {
            printf("{\"ok\":true,\"file\":"); jstr(name); printf("}\n");
        } else fail("Nothing to back up yet.");
    } else fail("Unknown command.");

    destroyQueue(&pq);
    destroyRegistry(&reg);
    return 0;
}
