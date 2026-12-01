#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include "priority_queue.h"

/* The ONE rule that decides who is served first:
   1) smaller priority number wins (Emergency < Urgent < Normal)
   2) if equal, smaller arrivalSeq wins (arrived earlier)          */
static int servedBefore(const Patient *a, const Patient *b) {
    if (a->priority != b->priority) return a->priority < b->priority;
    return a->arrivalSeq < b->arrivalSeq;
}

static void swapPatients(Patient *a, Patient *b) {
    Patient t = *a; *a = *b; *b = t;
}

static void heapifyUp(PriorityQueue *pq, int i) {
    while (i > 0) {
        int parent = (i - 1) / 2;
        if (!servedBefore(&pq->data[i], &pq->data[parent])) break;
        swapPatients(&pq->data[i], &pq->data[parent]);
        i = parent;
    }
}

static void heapifyDown(PriorityQueue *pq, int i) {
    for (;;) {
        int l = 2 * i + 1, r = 2 * i + 2, best = i;
        if (l < pq->size && servedBefore(&pq->data[l], &pq->data[best])) best = l;
        if (r < pq->size && servedBefore(&pq->data[r], &pq->data[best])) best = r;
        if (best == i) break;
        swapPatients(&pq->data[i], &pq->data[best]);
        i = best;
    }
}

int initQueue(PriorityQueue *pq) {
    pq->size = 0;
    pq->capacity = 8;
    pq->data = malloc(pq->capacity * sizeof(Patient));
    return pq->data != NULL;
}

void destroyQueue(PriorityQueue *pq) {
    free(pq->data);
    pq->data = NULL;
    pq->size = pq->capacity = 0;
}

int isQueueEmpty(const PriorityQueue *pq) { return pq->size == 0; }

int insertPatient(PriorityQueue *pq, Patient p) {
    if (pq->size == pq->capacity) {              /* array full: double it */
        int newCap = pq->capacity * 2;
        Patient *bigger = realloc(pq->data, newCap * sizeof(Patient));
        if (!bigger) return 0;
        pq->data = bigger;
        pq->capacity = newCap;
    }
    p.status = STATUS_WAITING;
    pq->data[pq->size] = p;                      /* put at the end... */
    heapifyUp(pq, pq->size);                     /* ...then float it up */
    pq->size++;
    return 1;
}

int peekNextPatient(const PriorityQueue *pq, Patient *out) {
    if (isQueueEmpty(pq)) return 0;
    *out = pq->data[0];
    return 1;
}

int callNextPatient(PriorityQueue *pq, Patient *out) {
    if (isQueueEmpty(pq)) return 0;              /* empty-queue handling */
    *out = pq->data[0];
    out->status = STATUS_IN_PROGRESS;
    out->queuePosition = 0;
    pq->size--;
    pq->data[0] = pq->data[pq->size];            /* last item to the top... */
    heapifyDown(pq, 0);                          /* ...then sink it down */
    return 1;
}

/* Position = 1 + number of waiting patients who are served before this one. */
int getQueuePosition(const PriorityQueue *pq, int id) {
    int idx = -1;
    for (int i = 0; i < pq->size; i++)
        if (pq->data[i].id == id) { idx = i; break; }
    if (idx < 0) return 0;
    int pos = 1;
    for (int i = 0; i < pq->size; i++)
        if (i != idx && servedBefore(&pq->data[i], &pq->data[idx])) pos++;
    return pos;
}

/* The heap array is NOT fully sorted. To get patients in serving order we
   copy the heap and remove from the copy one by one. The real queue is
   untouched. Returns the number of patients; *out must be free()'d.
   Each patient gets queuePosition 1, 2, 3 ... Returns -1 if out of memory. */
int snapshotQueue(const PriorityQueue *pq, Patient **out) {
    *out = NULL;
    if (isQueueEmpty(pq)) return 0;
    PriorityQueue copy;
    copy.size = copy.capacity = pq->size;
    copy.data = malloc(pq->size * sizeof(Patient));
    Patient *list = malloc(pq->size * sizeof(Patient));
    if (!copy.data || !list) { free(copy.data); free(list); return -1; }
    memcpy(copy.data, pq->data, pq->size * sizeof(Patient));
    for (int i = 0; i < pq->size; i++) {
        callNextPatient(&copy, &list[i]);
        list[i].status = STATUS_WAITING;
        list[i].queuePosition = i + 1;
    }
    destroyQueue(&copy);
    *out = list;
    return pq->size;
}

void displayPatientQueue(const PriorityQueue *pq) {
    Patient *list;
    int n = snapshotQueue(pq, &list);
    if (n < 0) { printf("Out of memory.\n"); return; }
    if (n == 0) { printf("The waiting queue is empty.\n"); return; }
    printf("%-4s %-6s %-20s %-10s %-19s %s\n",
           "Pos", "ID", "Name", "Priority", "Registered", "Ahead");
    printf("---------------------------------------------------------------------\n");
    for (int i = 0; i < n; i++) {
        char id[12];
        formatPatientId(list[i].id, id);
        printf("%-4d %-6s %-20.20s %-10s %s %s  %d\n", list[i].queuePosition, id,
               list[i].name, priorityToText(list[i].priority),
               list[i].regDate, list[i].regTime, i);
    }
    printf("Total waiting: %d\n", n);
    free(list);
}
