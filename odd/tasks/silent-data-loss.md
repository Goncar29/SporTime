# No silent data loss in contacts, blocked people, My body and history

Objective: fix in the features already in production the data-loss flaws found while building muscle corrections (muscle-map.md, D12, L13-L15).
Branch: fix/silent-data-loss, from main at 8bae6d9.

## Specs

- S1. User, standing rule: "cuando veas que los test salen en verdes no confies, hay que tener evidencia de que todo salga correctamente".
- S2. The agent reported these flaws, all rare and all in production, and proposed fixing them in a separate PR before "Mis ejercicios" (T4b). The user merged #50 with that order on the table ("ya mergeé").
  1. After the live read of a list fails, one save makes the list incomplete until the app is reloaded, and turns off the retry. Contacts, blocked people, My body and history.
  2. A removal made while the connection is stalled at start-up is lost if the app is closed, and the removed item comes back. Contacts, blocked people and My body.
  3. My body: a day held from an earlier visit that the server refuses late disappears without a notice.
  4. My body: a late refusal can write a day back to the device after the account's data was discarded.
  5. Editing a history session is the only write that does not make the other tabs wait for it before a sign-out.

## Decisions (agent-owned, proposed to the user)

- D1. No new features, texts only where a notice needs one, no change to Firestore rules, paths or document formats. Values already held on users' devices by the current version must still be read and sent.
- D2. S2.1: a failed read stays failed until a new subscription answers; a save never counts as an answer and starts a new subscription. Fixed once in the shared code, keeping what every caller does today when nothing fails.
- D3. S2.2: a removal is held on the device like a save, with an explicit marker, sent again after a reload, and hides the item meanwhile. An unreadable held value never removes anything. It counts as unsent work for a sign-out. Same approach as src/history/infrastructure/firestoreMuscleCorrections.ts.
- D4. Blocked people is also a safety feature: unblocking may be lost, but a block must never be undone by a late or repeated removal.
- D5. Every flaw is first reproduced with a failing test through the real adapter and outbox over the late, offline-capable Firestore double (src/history/infrastructure/testing/deviceFirestore.ts). One that cannot be reproduced is reported, not "fixed".

## Tasks

- [ ] T1 (S2.1, S2.5, D2) Failed reads in the shared list and outbox; history edits held for the other tabs. Audit every other live list and every other write in main.tsx for the same two flaws. Route: worker, test-first; risk 1, own commit. Commit:
- [ ] T2 (S2.2-S2.4, D3, D4) Durable removals in contacts, blocked people and My body; My body's late refusals and writes after a discard. Audit removals in saved workouts, routines and history. Route: worker after T1, test-first; risk 1, own commit. Commit:
- [ ] T3 Reviews, independent verify, pruebas, evidence at phone size, PR. Route: parent. Evidence:

## Log

- L1 (2026-12-23): Opened from the findings recorded in muscle-map.md L13-L15 and in the reports of T4a2 and T4a2b. PR #50 was merged (8bae6d9, same tree as the tested 24ab5f7) and hosting:live deployed; the live bundle has the correction texts and the hammer fix, and no fake auth.
