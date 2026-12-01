#ifndef VALIDATION_H
#define VALIDATION_H
#include "patient.h"
int isValidName(const char *s);
int isValidSymptoms(const char *s);
int normalizePhone(const char *in, char *out);   /* out >= 15 bytes; "" -> "-" */
int normalizeGender(const char *in, char *out);  /* out >= 10 bytes; "" -> "-" */
int equalsIgnoreCase(const char *a, const char *b);   /* portable: 1 if equal ignoring A/a */
int parseIntStrict(const char *s, int min, int max, int *out);
int parsePriorityText(const char *s, Priority *out); /* "1".."3" or emergency/urgent/normal */
#endif
