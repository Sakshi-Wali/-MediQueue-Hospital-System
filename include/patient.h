#ifndef PATIENT_H
#define PATIENT_H
#include <time.h>

/* Lower number = more important. The heap relies on this. */
typedef enum { PRIORITY_EMERGENCY = 1, PRIORITY_URGENT = 2, PRIORITY_NORMAL = 3 } Priority;
typedef enum { STATUS_WAITING = 0, STATUS_IN_PROGRESS = 1, STATUS_COMPLETED = 2 } Status;

typedef struct {
    int    id;
    char   name[50];
    int    age;
    char   gender[10];       /* "M", "F", "O" or "-" */
    char   symptoms[100];
    char   phone[15];        /* fictional numbers only, "-" if none */
    Priority priority;
    Status status;
    char   regDate[11];      /* YYYY-MM-DD */
    char   regTime[9];       /* HH:MM:SS   */
    time_t registeredAt;
    time_t calledAt;         /* 0 until the patient is called */
    time_t completedAt;      /* 0 until consultation is complete */
    long   arrivalSeq;       /* 1,2,3... never reused: keeps first-come-first-served */
    int    archived;  /* 0 = active, 1 = archived */
    int    queuePosition;    /* calculated, 0 when not waiting */
} Patient;

const char *priorityToText(Priority p);
const char *statusToText(Status s);
void formatPatientId(int id, char *buf);        /* 7 -> "P007"  (buf >= 12 bytes) */
int  parsePatientId(const char *text, int *id); /* "P007" or "7" -> 7, returns 1 if valid */

#endif
