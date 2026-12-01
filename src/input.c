#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <ctype.h>
#include "input.h"

void readLine(const char *prompt, char *buf, int size) {
    printf("%s", prompt);
    fflush(stdout);
    if (!fgets(buf, size, stdin)) {                 /* Ctrl+Z / end of input */
        printf("\nInput closed. Data is already saved. Goodbye.\n");
        exit(0);
    }
    if (!strchr(buf, '\n')) {                       /* line was longer than buffer */
        int ch;
        while ((ch = getchar()) != '\n' && ch != EOF) { }
    }
    buf[strcspn(buf, "\r\n")] = '\0';
    char *start = buf;                              /* trim spaces at both ends */
    while (isspace((unsigned char)*start)) start++;
    memmove(buf, start, strlen(start) + 1);
    for (int i = (int)strlen(buf) - 1; i >= 0 && isspace((unsigned char)buf[i]); i--) buf[i] = '\0';
}

int readIntInRange(const char *prompt, int min, int max) {
    char line[64];
    for (;;) {
        readLine(prompt, line, sizeof line);
        char *end;
        long v = strtol(line, &end, 10);
        if (line[0] != '\0' && *end == '\0' && v >= min && v <= max) return (int)v;
        printf("  Invalid input. Please enter a whole number from %d to %d.\n", min, max);
    }
}

int readYesNo(const char *prompt) {
    char line[16];
    for (;;) {
        readLine(prompt, line, sizeof line);
        if (strcmp(line, "y") == 0 || strcmp(line, "Y") == 0) return 1;
        if (strcmp(line, "n") == 0 || strcmp(line, "N") == 0) return 0;
        printf("  Please type y or n.\n");
    }
}

void readName(char *buf, int size) {
    for (;;) {
        readLine("Patient name: ", buf, size);
        int ok = strlen(buf) >= 2;
        for (char *c = buf; *c && ok; c++)
            if (!isalpha((unsigned char)*c) && *c != ' ' && *c != '.' && *c != '-' && *c != '\'')
                ok = 0;
        if (ok) return;
        printf("  Name must have at least 2 characters: letters, spaces, . - ' only.\n");
    }
}

void readGender(char *buf, int size) {
    for (;;) {
        readLine("Gender - M, F, O or press Enter to skip: ", buf, size);
        if (buf[0] == '\0') { strcpy(buf, "-"); return; }
        if (strlen(buf) == 1 && strchr("MFOmfo", buf[0])) {
            buf[0] = (char)toupper((unsigned char)buf[0]);
            return;
        }
        printf("  Please enter M, F, O or leave it empty.\n");
    }
}

void readSymptoms(char *buf, int size) {
    for (;;) {
        readLine("Symptoms: ", buf, size);
        if (buf[0] != '\0' && !strchr(buf, '|')) return;
        printf("  Symptoms cannot be empty or contain the | character.\n");
    }
}

void readPhone(char *buf, int size) {
    for (;;) {
        readLine("Phone (fictional, optional - Enter to skip): ", buf, size);
        if (buf[0] == '\0') { strcpy(buf, "-"); return; }
        int len = (int)strlen(buf), ok = len >= 7 && len <= 14;
        for (int i = 0; i < len && ok; i++)
            if (!isdigit((unsigned char)buf[i]) && !(i == 0 && buf[i] == '+')) ok = 0;
        if (ok) return;
        printf("  Phone must be 7-14 digits (optional leading +).\n");
    }
}
