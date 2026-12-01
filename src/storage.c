#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include "storage.h"

/* File format: one patient per line, fields separated by '|' :
   id|name|age|gender|symptoms|phone|priority|status|date|time|registeredAt|calledAt|completedAt|arrivalSeq */
#define FIELD_COUNT 15

int savePatientRecords(const PatientRegistry *reg, const char *path) {
    FILE *f = fopen(path, "w");
    if (!f) return 0;
    for (int i = 0; i < reg->count; i++) {
        const Patient *p = &reg->items[i];
        fprintf(f, "%d|%s|%d|%s|%s|%s|%d|%d|%s|%s|%.0f|%.0f|%.0f|%ld|%d\n",
                p->id, p->name, p->age, p->gender, p->symptoms, p->phone,
                (int)p->priority, (int)p->status, p->regDate, p->regTime,
                (double)p->registeredAt, (double)p->calledAt,
                (double)p->completedAt, p->arrivalSeq, p->archived);  
    }
    return fclose(f) == 0;
}

/* Cut a line into fields at each '|'. Returns how many fields were found. */
static int splitLine(char *line, char *fields[], int max) {
    int n = 0;
    fields[n++] = line;
    for (char *c = line; *c && n < max; c++)
        if (*c == '|') { *c = '\0'; fields[n++] = c + 1; }
    return n;
}

static int parseLine(char *line, Patient *p) {
    char *f[FIELD_COUNT];
    int fieldCount = splitLine(line, f, FIELD_COUNT);
    if (fieldCount != 14 && fieldCount != 15) return 0;
    memset(p, 0, sizeof *p);
    p->id = atoi(f[0]);
    snprintf(p->name, sizeof p->name, "%s", f[1]);
    p->age = atoi(f[2]);
    snprintf(p->gender, sizeof p->gender, "%s", f[3]);
    snprintf(p->symptoms, sizeof p->symptoms, "%s", f[4]);
    snprintf(p->phone, sizeof p->phone, "%s", f[5]);
    int pr = atoi(f[6]), st = atoi(f[7]);
    snprintf(p->regDate, sizeof p->regDate, "%s", f[8]);
    snprintf(p->regTime, sizeof p->regTime, "%s", f[9]);
    p->registeredAt = (time_t)atof(f[10]);
    p->calledAt     = (time_t)atof(f[11]);
    p->completedAt  = (time_t)atof(f[12]);
    p->arrivalSeq   = atol(f[13]);
    p->archived = (fieldCount == 15) ? atoi(f[14]) : 0;
    if (p->id <= 0 || p->name[0] == '\0' || pr < 1 || pr > 3 || st < 0 || st > 2 ||
        p->arrivalSeq <= 0 || (p->archived != 0 && p->archived != 1)) return 0; 
    p->priority = (Priority)pr;
    p->status = (Status)st;
    return 1;
}

int loadPatientRecordsEx(PatientRegistry *reg, PriorityQueue *pq, const char *path, int *skipped) {
    FILE *f = fopen(path, "r");
    *skipped = 0;
    if (!f) return -1;
    char line[512];
    int lineNo = 0, loaded = 0;
    while (fgets(line, sizeof line, f)) {
        lineNo++;
        line[strcspn(line, "\r\n")] = '\0';
        if (line[0] == '\0') continue;
        Patient p;
        if (!parseLine(line, &p) || !addRecord(reg, &p)) {   /* addRecord refuses duplicate IDs */
            fprintf(stderr, "Warning: line %d of %s is damaged or duplicate - skipped.\n", lineNo, path);
            (*skipped)++;
            continue;
        }
        if (p.status == STATUS_WAITING && !p.archived)     /* rebuild the heap from waiting patients */  
            insertPatient(pq, p);
        loaded++;
    }
    fclose(f);
    return loaded;
}

int loadPatientRecords(PatientRegistry *reg, PriorityQueue *pq, const char *path) {
    int skipped;
    return loadPatientRecordsEx(reg, pq, path, &skipped);
}

static int copyFile(const char *src, const char *dst) {
    FILE *in = fopen(src, "rb");
    if (!in) return 0;
    FILE *out = fopen(dst, "wb");
    if (!out) { fclose(in); return 0; }
    char buf[1024];
    size_t n;
    while ((n = fread(buf, 1, sizeof buf, in)) > 0)
        if (fwrite(buf, 1, n, out) != n) { fclose(in); fclose(out); return 0; }
    fclose(in);
    return fclose(out) == 0;
}

int backupPatientRecordsAs(const char *path, const char *suffix, char *backupName, int size) {
    FILE *probe = fopen(path, "rb");
    if (!probe) return 0;
    fclose(probe);
    time_t now = time(NULL);
    char stamp[32];
    strftime(stamp, sizeof stamp, "%Y%m%d_%H%M%S", localtime(&now));
    snprintf(backupName, size, "backup_%s%s.txt", stamp, suffix);
    return copyFile(path, backupName);
}

int backupPatientRecords(const char *path, char *backupName, int size) {
    return backupPatientRecordsAs(path, "", backupName, size);
}

/* Check a whole file: every line must parse and no patient ID may repeat. */
int validatePatientFile(const char *path, int *records, int *badLine) {
    FILE *f = fopen(path, "r");
    *records = 0; *badLine = 0;
    if (!f) return 0;
    PatientRegistry tmp;
    if (!initRegistry(&tmp)) { fclose(f); return 0; }
    char line[512];
    int lineNo = 0, ok = 1;
    while (fgets(line, sizeof line, f)) {
        lineNo++;
        line[strcspn(line, "\r\n")] = '\0';
        if (line[0] == '\0') continue;
        Patient p;
        if (!parseLine(line, &p) || !addRecord(&tmp, &p)) { ok = 0; *badLine = lineNo; break; }
        (*records)++;
    }
    fclose(f);
    destroyRegistry(&tmp);
    return ok;
}

int restorePatientRecords(const char *backupPath, const char *dataPath, char *safetyName, int size,
                          int *records, char *err, int errSize) {
    int bad = 0;
    safetyName[0] = '\0';
    FILE *f = fopen(backupPath, "r");
    if (!f) { snprintf(err, errSize, "Backup file not found."); return 0; }
    fclose(f);
    if (!validatePatientFile(backupPath, records, &bad)) {          /* never restore a damaged file */
        if (bad) snprintf(err, errSize, "Backup is damaged or has duplicate patient IDs (line %d). Nothing was changed.", bad);
        else     snprintf(err, errSize, "Could not read the backup file. Nothing was changed.");
        return 0;
    }
    FILE *cur = fopen(dataPath, "rb");                              /* safety copy of current data */
    if (cur) {
        fclose(cur);
        if (!backupPatientRecordsAs(dataPath, "_pre-restore", safetyName, size)) {
            snprintf(err, errSize, "Could not make a safety backup first. Nothing was changed.");
            return 0;
        }
    }
    char tmp[300];
    snprintf(tmp, sizeof tmp, "%s.restore.tmp", dataPath);
    if (!copyFile(backupPath, tmp)) { snprintf(err, errSize, "Could not write the restored file. Nothing was changed."); return 0; }
    remove(dataPath);
    if (rename(tmp, dataPath) != 0) {
        snprintf(err, errSize, "Could not replace the patient file. Your data is safe in %s.", safetyName[0] ? safetyName : backupPath);
        return 0;
    }
    return 1;
}
