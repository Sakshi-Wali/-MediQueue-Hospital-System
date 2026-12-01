#ifndef PRIORITY_QUEUE_H
#define PRIORITY_QUEUE_H
#include "patient.h"

/* A binary min-heap stored in a dynamic array. */
typedef struct {
    Patient *data;
    int size;       /* patients currently in the heap */
    int capacity;   /* slots allocated */
} PriorityQueue;

int  initQueue(PriorityQueue *pq);
void destroyQueue(PriorityQueue *pq);
int  isQueueEmpty(const PriorityQueue *pq);

int  insertPatient(PriorityQueue *pq, Patient p);        /* O(log n) */
int  peekNextPatient(const PriorityQueue *pq, Patient *out); /* O(1)  */
int  callNextPatient(PriorityQueue *pq, Patient *out);   /* O(log n) */
int  getQueuePosition(const PriorityQueue *pq, int id);  /* O(n); 0 = not found */
int  snapshotQueue(const PriorityQueue *pq, Patient **out); /* sorted copy, O(n log n) */
void displayPatientQueue(const PriorityQueue *pq);       /* O(n log n) */

#endif
