#include <stdio.h>
#include <string.h>
#include "priority_queue.h"

static long seq = 0;
static Patient make(int id, const char *name, Priority pr) {
    Patient p; memset(&p, 0, sizeof p);
    p.id = id; strncpy(p.name, name, 49); p.priority = pr;
    p.arrivalSeq = ++seq; strcpy(p.regTime, "09:00:00");
    return p;
}

int main(void) {
    PriorityQueue pq; Patient p;
    initQueue(&pq);

    printf("--- Test 1: empty queue ---\n");
    printf("callNext on empty returns %d (expected 0)\n", callNextPatient(&pq, &p));
    displayPatientQueue(&pq);

    printf("\n--- Test 2: mixed priorities, ties ---\n");
    insertPatient(&pq, make(1, "Asha (Normal)",     PRIORITY_NORMAL));
    insertPatient(&pq, make(2, "Bilal (Urgent)",    PRIORITY_URGENT));
    insertPatient(&pq, make(3, "Chitra (Emerg)",    PRIORITY_EMERGENCY));
    insertPatient(&pq, make(4, "Dev (Normal)",      PRIORITY_NORMAL));
    insertPatient(&pq, make(5, "Esha (Emerg)",      PRIORITY_EMERGENCY));
    insertPatient(&pq, make(6, "Farid (Urgent)",    PRIORITY_URGENT));
    displayPatientQueue(&pq);
    printf("Expected order: 3 5 2 6 1 4\n");
    printf("Position of ID 4 = %d (expected 6)\n", getQueuePosition(&pq, 4));

    printf("\n--- Test 3: call patients one by one ---\n");
    printf("Order called: ");
    while (callNextPatient(&pq, &p)) printf("%d ", p.id);
    printf("\n");

    printf("\n--- Test 4: growth beyond initial capacity (50 patients) ---\n");
    for (int i = 0; i < 50; i++)
        insertPatient(&pq, make(100 + i, "Bulk", (Priority)(1 + i % 3)));
    long lastSeq = 0; int lastPr = 0, ok = 1;
    while (callNextPatient(&pq, &p)) {
        if ((int)p.priority < lastPr || ((int)p.priority == lastPr && p.arrivalSeq < lastSeq)) ok = 0;
        lastPr = p.priority; lastSeq = p.arrivalSeq;
    }
    printf("Order correct for all 50: %s\n", ok ? "YES" : "NO");
    destroyQueue(&pq);
    return 0;
}
