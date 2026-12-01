#ifndef INPUT_H
#define INPUT_H

void readLine(const char *prompt, char *buf, int size);          /* trimmed line; exits program on end-of-input */
int  readIntInRange(const char *prompt, int min, int max);       /* repeats until valid */
int  readYesNo(const char *prompt);                              /* 1 = yes, 0 = no */
void readName(char *buf, int size);
void readGender(char *buf, int size);
void readSymptoms(char *buf, int size);
void readPhone(char *buf, int size);

#endif
