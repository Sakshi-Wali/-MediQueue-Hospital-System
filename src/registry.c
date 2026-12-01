#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <ctype.h>
#include "registry.h"

int initRegistry(PatientRegistry *reg) {
    reg->count = 0;
    reg->capacity = 16;
    reg->nextId = 1;
    reg->nextSeq = 1;
    reg->items = malloc(reg->capacity * sizeof(Patient));
    return reg->items != NULL;
}

void destroyRegistry(PatientRegistry *reg) {
    free(reg->items);
    reg->items = NULL;
    reg->count = reg->capacity = 0;
}

int findIndexById(const PatientRegistry *reg, int id) {
    for (int i = 0; i < reg->count; i++)
        if (reg->items[i].id == id) return i;
    return -1;
}

int countByStatus(const PatientRegistry *reg, Status s) {
    int n = 0;
    for (int i = 0; i < reg->count; i++)
        if (reg->items[i].status == s) n++;
    return n;
}

int addRecord(PatientRegistry *reg, const Patient *p) {
    if (findIndexById(reg, p->id) >= 0) return 0;          /* duplicate ID check */
    if (reg->count == reg->capacity) {
        Patient *bigger = realloc(reg->items, reg->capacity * 2 * sizeof(Patient));
        if (!bigger) return 0;
        reg->items = bigger;
        reg->capacity *= 2;
    }
    reg->items[reg->count++] = *p;
    if (p->id >= reg->nextId)       reg->nextId  = p->id + 1;      /* keep counters ahead */
    if (p->arrivalSeq >= reg->nextSeq) reg->nextSeq = p->arrivalSeq + 1;
    return 1;
}

int registerPatient(PatientRegistry *reg, PriorityQueue *pq,
                    const char *name, int age, const char *gender,
                    const char *symptoms, const char *phone,
                    Priority priority, Patient *result) {
    Patient p;
    memset(&p, 0, sizeof p);
    p.id = reg->nextId;                      /* automatic ID */
    p.arrivalSeq = reg->nextSeq;             /* arrival order number */
    snprintf(p.name, sizeof p.name, "%s", name);
    p.age = age;
    snprintf(p.gender, sizeof p.gender, "%s", gender);
    snprintf(p.symptoms, sizeof p.symptoms, "%s", symptoms);
    snprintf(p.phone, sizeof p.phone, "%s", phone);
    p.priority = priority;
    p.status = STATUS_WAITING;

    time_t now = time(NULL);
    struct tm *t = localtime(&now);
    p.registeredAt = now;
    strftime(p.regDate, sizeof p.regDate, "%Y-%m-%d", t);
    strftime(p.regTime, sizeof p.regTime, "%H:%M:%S", t);

    if (!addRecord(reg, &p)) return 0;
    if (!insertPatient(pq, p)) {             /* undo if the queue is out of memory */
        reg->count--;
        return 0;
    }
    p.queuePosition = getQueuePosition(pq, p.id);
    *result = p;
    return 1;
}

int callNextPatientAndUpdate(PatientRegistry *reg, PriorityQueue *pq, Patient *out) {
    Patient p;
    if (!callNextPatient(pq, &p)) return 0;          /* empty queue */
    int idx = findIndexById(reg, p.id);
    if (idx < 0) return 0;                           /* should never happen */
    reg->items[idx].status = STATUS_IN_PROGRESS;
    reg->items[idx].calledAt = time(NULL);
    reg->items[idx].queuePosition = 0;
    *out = reg->items[idx];
    return 1;
}

int markConsultationComplete(PatientRegistry *reg, int id) {
    int idx = findIndexById(reg, id);
    if (idx < 0) return 0;
    if (reg->items[idx].status != STATUS_IN_PROGRESS) return -1;
    reg->items[idx].status = STATUS_COMPLETED;
    reg->items[idx].completedAt = time(NULL);
    return 1;
}

static int containsIgnoreCase(const char *text, const char *part) {
    size_t n = strlen(part);
    if (n == 0) return 0;
    for (; *text; text++) {
        size_t i = 0;
        while (i < n && text[i] &&
               tolower((unsigned char)text[i]) == tolower((unsigned char)part[i])) i++;
        if (i == n) return 1;
    }
    return 0;
}

/* Linear search. Fills matches[] with indexes, returns how many. */
int searchByName(const PatientRegistry *reg, const char *text, int *matches) {
    int n = 0;
    for (int i = 0; i < reg->count; i++)
        if (containsIgnoreCase(reg->items[i].name, text)) matches[n++] = i;
    return n;
}

void loadSampleData(PatientRegistry *reg, PriorityQueue *pq) {
    /* All names and phone numbers are fictional. */
    static const struct { const char *n; int a; const char *g; const char *s;
                          const char *ph; Priority pr; } demo[] = {
        {"Aarav Sharma", 34, "M", "Mild fever and cough",     "5550101", PRIORITY_NORMAL},
        {"Meera Nair",   67, "F", "Chest pain",               "5550102", PRIORITY_EMERGENCY},
        {"Rohan Das",    25, "M", "Sprained ankle",           "5550103", PRIORITY_URGENT},
        {"Sana Khan",    41, "F", "Routine check-up",         "-",       PRIORITY_NORMAL},
        {"Karan Mehta",  52, "M", "Difficulty breathing",     "5550105", PRIORITY_EMERGENCY},
        {"Lata Iyer",    29, "F", "Deep cut on hand",         "5550106", PRIORITY_URGENT}
    };
    Patient p;
    for (int i = 0; i < 6; i++)
        registerPatient(reg, pq, demo[i].n, demo[i].a, demo[i].g, demo[i].s,
                        demo[i].ph, demo[i].pr, &p);
}

void printTableHeader(void) {
    printf("%-6s %-20s %-4s %-10s %-12s %s\n",
           "ID", "Name", "Age", "Priority", "Status", "Registered");
    printf("---------------------------------------------------------------------\n");
}

void printPatientRow(const Patient *p) {
    char id[12];
    formatPatientId(p->id, id);
    printf("%-6s %-20.20s %-4d %-10s %-12s %s %s\n", id, p->name, p->age,
           priorityToText(p->priority), statusToText(p->status), p->regDate, p->regTime);
}

static void formatTime(time_t t, char *buf, size_t size) {
    if (t == 0) { snprintf(buf, size, "-"); return; }
    struct tm *tm = localtime(&t);
    strftime(buf, size, "%Y-%m-%d %H:%M:%S", tm);
}

void printPatientDetails(const Patient *p) {
    char id[12], called[24], done[24];
    formatPatientId(p->id, id);
    formatTime(p->calledAt, called, sizeof called);
    formatTime(p->completedAt, done, sizeof done);
    printf("  Patient ID : %s\n", id);
    printf("  Name       : %s\n", p->name);
    printf("  Age/Gender : %d / %s\n", p->age, p->gender);
    printf("  Symptoms   : %s\n", p->symptoms);
    printf("  Phone      : %s\n", p->phone);
    printf("  Priority   : %s\n", priorityToText(p->priority));
    printf("  Status     : %s\n", statusToText(p->status));
    printf("  Registered : %s %s (arrival no. %ld)\n", p->regDate, p->regTime, p->arrivalSeq);
    printf("  Called at  : %s\n", called);
    printf("  Completed  : %s\n", done);
}
