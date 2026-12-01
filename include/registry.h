#ifndef REGISTRY_H
#define REGISTRY_H
#include "patient.h"
#include "priority_queue.h"

/* Registry = list of EVERY patient ever registered (waiting, in progress,
   completed). The heap only holds the WAITING ones. */
typedef struct {
    Patient *items;
    int count;
    int capacity;
    int  nextId;     /* next automatic patient ID  */
    long nextSeq;    /* next arrival sequence number */
} PatientRegistry;

int  initRegistry(PatientRegistry *reg);
void destroyRegistry(PatientRegistry *reg);
int  addRecord(PatientRegistry *reg, const Patient *p);   /* rejects duplicate IDs */
int  findIndexById(const PatientRegistry *reg, int id);   /* -1 if not found */
int  countByStatus(const PatientRegistry *reg, Status s);

int  registerPatient(PatientRegistry *reg, PriorityQueue *pq,
                     const char *name, int age, const char *gender,
                     const char *symptoms, const char *phone,
                     Priority priority, Patient *result);
int  callNextPatientAndUpdate(PatientRegistry *reg, PriorityQueue *pq, Patient *out);
int  markConsultationComplete(PatientRegistry *reg, int id); /* 1 ok, 0 not found, -1 not in progress */
int  searchByName(const PatientRegistry *reg, const char *text, int *matches);
void loadSampleData(PatientRegistry *reg, PriorityQueue *pq);

void printTableHeader(void);
void printPatientRow(const Patient *p);
void printPatientDetails(const Patient *p);

#endif
