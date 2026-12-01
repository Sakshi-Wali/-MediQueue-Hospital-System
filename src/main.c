#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include "registry.h"
#include "storage.h"
#include "input.h"

#define DATA_FILE "patients.txt"

static PriorityQueue   queue;
static PatientRegistry registry;

static void saveNow(void) {
    if (!savePatientRecords(&registry, DATA_FILE))
        printf("WARNING: could not save to %s. Changes may be lost!\n", DATA_FILE);
}

static void showMenu(void) {
    printf("\n=========== HOSPITAL PATIENT MANAGEMENT (Priority Queue) ===========\n");
    printf(" 1. Register new patient\n");
    printf(" 2. Call next patient\n");
    printf(" 3. Mark consultation complete\n");
    printf(" 4. Display waiting queue\n");
    printf(" 5. View patients in consultation\n");
    printf(" 6. Search patient (by ID or name)\n");
    printf(" 7. View all records\n");
    printf(" 8. Backup records\n");
    printf(" 9. Load demo sample data (fictional)\n");
    printf(" 0. Save and exit\n");
    printf("====================================================================\n");
}

static void handleRegister(void) {
    char name[50], gender[10], symptoms[100], phone[15];
    printf("\n--- Register Patient ---\n");
    readName(name, sizeof name);
    int age = readIntInRange("Age (0-120): ", 0, 120);
    readGender(gender, sizeof gender);
    readSymptoms(symptoms, sizeof symptoms);
    printf("Priority:  1 = Emergency   2 = Urgent   3 = Normal\n");
    int pr = readIntInRange("Choose priority (1-3): ", 1, 3);
    readPhone(phone, sizeof phone);

    Patient p;
    if (!registerPatient(&registry, &queue, name, age, gender, symptoms, phone,
                         (Priority)pr, &p)) {
        printf("ERROR: could not register the patient (out of memory or duplicate ID).\n");
        return;
    }
    saveNow();
    char id[12];
    formatPatientId(p.id, id);
    printf("\nSUCCESS: patient registered.\n");
    printf("  Patient ID     : %s\n", id);
    printf("  Priority       : %s\n", priorityToText(p.priority));
    printf("  Registered at  : %s %s\n", p.regDate, p.regTime);
    printf("  Queue position : %d (patients ahead: %d)\n", p.queuePosition, p.queuePosition - 1);
}

static void handleCallNext(void) {
    Patient p;
    if (!callNextPatientAndUpdate(&registry, &queue, &p)) {
        printf("\nThe waiting queue is empty. No patient to call.\n");
        return;
    }
    saveNow();
    char id[12];
    formatPatientId(p.id, id);
    printf("\nNOW CALLING: %s - %s (%s)\n", id, p.name, priorityToText(p.priority));
    printf("Symptoms: %s\n", p.symptoms);
    printf("Patients still waiting: %d\n", queue.size);
}

static void showInProgress(void) {
    int shown = 0;
    for (int i = 0; i < registry.count; i++) {
        if (registry.items[i].status != STATUS_IN_PROGRESS) continue;
        if (!shown) printTableHeader();
        printPatientRow(&registry.items[i]);
        shown++;
    }
    if (!shown) printf("No patient is currently in consultation.\n");
}

static void handleComplete(void) {
    printf("\n--- Mark Consultation Complete ---\n");
    if (countByStatus(&registry, STATUS_IN_PROGRESS) == 0) {
        printf("No patient is currently in consultation.\n");
        return;
    }
    showInProgress();
    char line[32];
    int id;
    readLine("Enter the Patient ID to complete (e.g. P003 or 3): ", line, sizeof line);
    if (!parsePatientId(line, &id)) { printf("Invalid patient ID.\n"); return; }
    int idx = findIndexById(&registry, id);
    if (idx < 0) { printf("No patient with that ID.\n"); return; }
    if (registry.items[idx].status != STATUS_IN_PROGRESS) {
        printf("That patient is %s, not in consultation. Nothing changed.\n",
               statusToText(registry.items[idx].status));
        return;
    }
    char text[128];
    snprintf(text, sizeof text, "Mark %s as completed? (y/n): ", registry.items[idx].name);
    if (!readYesNo(text)) { printf("Cancelled.\n"); return; }
    if (markConsultationComplete(&registry, id) == 1) {
        saveNow();
        printf("Consultation completed for %s.\n", registry.items[idx].name);
    }
}

static void handleSearch(void) {
    printf("\n--- Search ---\n  1. By patient ID\n  2. By name\n");
    int mode = readIntInRange("Choose (1-2): ", 1, 2);
    char line[64];
    if (mode == 1) {
        int id;
        readLine("Patient ID (e.g. P003 or 3): ", line, sizeof line);
        if (!parsePatientId(line, &id)) { printf("Invalid patient ID.\n"); return; }
        int idx = findIndexById(&registry, id);
        if (idx < 0) { printf("No patient found with that ID.\n"); return; }
        printPatientDetails(&registry.items[idx]);
        if (registry.items[idx].status == STATUS_WAITING)
            printf("  Queue pos. : %d\n", getQueuePosition(&queue, id));
    } else {
        readLine("Name (or part of it): ", line, sizeof line);
        if (line[0] == '\0') { printf("Please type something to search for.\n"); return; }
        int *hits = malloc((registry.count > 0 ? registry.count : 1) * sizeof(int));
        if (!hits) { printf("Out of memory.\n"); return; }
        int n = searchByName(&registry, line, hits);
        if (n == 0) printf("No patient matches \"%s\".\n", line);
        else {
            printf("%d match(es):\n", n);
            printTableHeader();
            for (int i = 0; i < n; i++) printPatientRow(&registry.items[hits[i]]);
        }
        free(hits);
    }
}

static void handleViewAll(void) {
    if (registry.count == 0) { printf("\nNo patient records yet.\n"); return; }
    printf("\nAll records (%d):\n", registry.count);
    printTableHeader();
    for (int i = 0; i < registry.count; i++) printPatientRow(&registry.items[i]);
    printf("Waiting: %d | In progress: %d | Completed: %d\n",
           countByStatus(&registry, STATUS_WAITING),
           countByStatus(&registry, STATUS_IN_PROGRESS),
           countByStatus(&registry, STATUS_COMPLETED));
}

static void handleBackup(void) {
    char name[64];
    saveNow();
    if (backupPatientRecords(DATA_FILE, name, sizeof name))
        printf("Backup created: %s\n", name);
    else
        printf("Backup failed (is there anything saved yet?).\n");
}

static void handleSample(void) {
    if (registry.count > 0 &&
        !readYesNo("Records already exist. Add demo patients anyway? (y/n): ")) return;
    loadSampleData(&registry, &queue);
    saveNow();
    printf("6 fictional demo patients added. Choose option 4 to see the queue.\n");
}

int main(void) {
    if (!initQueue(&queue) || !initRegistry(&registry)) {
        printf("Fatal: not enough memory to start.\n");
        return 1;
    }
    int n = loadPatientRecords(&registry, &queue, DATA_FILE);
    if (n < 0) printf("No saved file found. Starting with an empty system.\n");
    else       printf("Loaded %d record(s) from %s (%d waiting).\n", n, DATA_FILE, queue.size);
    printf("Educational demo - fictional patient data only. Not a real triage system.\n");

    for (;;) {
        showMenu();
        int choice = readIntInRange("Enter your choice (0-9): ", 0, 9);
        switch (choice) {
            case 1: handleRegister();  break;
            case 2: handleCallNext();  break;
            case 3: handleComplete();  break;
            case 4: printf("\n--- Waiting Queue (Emergency > Urgent > Normal, then arrival) ---\n");
                    displayPatientQueue(&queue); break;
            case 5: printf("\n--- In Consultation ---\n"); showInProgress(); break;
            case 6: handleSearch();    break;
            case 7: handleViewAll();   break;
            case 8: handleBackup();    break;
            case 9: handleSample();    break;
            case 0:
                saveNow();
                destroyQueue(&queue);
                destroyRegistry(&registry);
                printf("Records saved to %s. Goodbye!\n", DATA_FILE);
                return 0;
        }
    }
}
