#include <stdio.h>
#include <stdlib.h>
#include <ctype.h>
#include "patient.h"

const char *priorityToText(Priority p) {
    switch (p) {
        case PRIORITY_EMERGENCY: return "Emergency";
        case PRIORITY_URGENT:    return "Urgent";
        default:                 return "Normal";
    }
}

const char *statusToText(Status s) {
    switch (s) {
        case STATUS_WAITING:     return "Waiting";
        case STATUS_IN_PROGRESS: return "In Progress";
        default:                 return "Completed";
    }
}

void formatPatientId(int id, char *buf) {
    snprintf(buf, 12, "P%03d", id);
}

int parsePatientId(const char *text, int *id) {
    while (isspace((unsigned char)*text)) text++;
    if (*text == 'P' || *text == 'p') text++;
    if (!isdigit((unsigned char)*text)) return 0;
    char *end;
    long v = strtol(text, &end, 10);
    while (isspace((unsigned char)*end)) end++;
    if (*end != '\0' || v <= 0 || v > 999999) return 0;
    *id = (int)v;
    return 1;
}
