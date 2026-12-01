#ifndef STORAGE_H
#define STORAGE_H
#include "registry.h"

int savePatientRecords(const PatientRegistry *reg, const char *path);   /* 1 ok, 0 failed */
int loadPatientRecords(PatientRegistry *reg, PriorityQueue *pq, const char *path);
        /* returns records loaded, or -1 if the file does not exist */
int loadPatientRecordsEx(PatientRegistry *reg, PriorityQueue *pq, const char *path, int *skipped);
int backupPatientRecordsAs(const char *path, const char *suffix, char *backupName, int size);
int validatePatientFile(const char *path, int *records, int *badLine);
int restorePatientRecords(const char *backupPath, const char *dataPath, char *safetyName, int size,
                          int *records, char *err, int errSize);
int backupPatientRecords(const char *path, char *backupName, int size); /* 1 ok, 0 failed */

#endif
