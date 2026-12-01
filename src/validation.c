#include <stdlib.h>
#include <string.h>
#include <ctype.h>
#include "validation.h"

int isValidName(const char *s) {
    size_t n = strlen(s);
    if (n < 2 || n > 49) return 0;
    for (; *s; s++)
        if (!isalpha((unsigned char)*s) && *s != ' ' && *s != '.' && *s != '-' && *s != '\'') return 0;
    return 1;
}

int isValidSymptoms(const char *s) {
    size_t n = strlen(s);
    if (n < 1 || n > 99) return 0;
    for (; *s; s++)
        if (*s == '|' || (unsigned char)*s < 0x20) return 0;
    return 1;
}

int normalizePhone(const char *in, char *out) {
    size_t n = strlen(in);
    if (n == 0 || strcmp(in, "-") == 0) { strcpy(out, "-"); return 1; }
    if (n < 7 || n > 14) return 0;
    for (size_t i = 0; i < n; i++)
        if (!isdigit((unsigned char)in[i]) && !(i == 0 && in[i] == '+')) return 0;
    strcpy(out, in);
    return 1;
}

int normalizeGender(const char *in, char *out) {
    if (in[0] == '\0' || strcmp(in, "-") == 0) { strcpy(out, "-"); return 1; }
    if (strlen(in) == 1 && strchr("MFOmfo", in[0])) { out[0] = (char)toupper((unsigned char)in[0]); out[1] = '\0'; return 1; }
    return 0;
}

int equalsIgnoreCase(const char *a, const char *b) {
    while (*a && *b) {
        if (tolower((unsigned char)*a) != tolower((unsigned char)*b)) return 0;
        a++; b++;
    }
    return *a == *b;
}

int parseIntStrict(const char *s, int min, int max, int *out) {
    char *end;
    long v = strtol(s, &end, 10);
    if (*s == '\0' || *end != '\0' || v < min || v > max) return 0;
    *out = (int)v;
    return 1;
}

int parsePriorityText(const char *s, Priority *out) {
    if (strcmp(s, "1") == 0 || equalsIgnoreCase(s, "emergency")) { *out = PRIORITY_EMERGENCY; return 1; }
    if (strcmp(s, "2") == 0 || equalsIgnoreCase(s, "urgent"))    { *out = PRIORITY_URGENT;    return 1; }
    if (strcmp(s, "3") == 0 || equalsIgnoreCase(s, "normal"))    { *out = PRIORITY_NORMAL;    return 1; }
    return 0;
}
