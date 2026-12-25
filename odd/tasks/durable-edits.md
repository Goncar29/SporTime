# Edits that last in saved workouts, routines and history

Objective: an edit of a saved workout, a routine or a history session made while the connection is stalled at start-up is never lost without a word. Follow-up of durable-removals.md (L5 there; the "Edits lost" row of L2).
Branch: fix/durable-edits, from main at 3db0feb (the version in production).

## Specs

- S1. User, standing rule: "cuando veas que los test salen en verdes no confies, hay que tener evidencia de que todo salga correctamente".
- S2. The agent reported: "en esa misma situación, una edición todavía puede perderse si cerrás la app. Hoy en producción pasa igual. No lo haría ahora, salvo que lo quieras." User: "sobre lo que dices de no lo harias ahora, tenemos tiempo podemos hacerlo".
- S3. An edit held on the device is not lost by closing the app, is sent by itself once possible, is what every screen shows meanwhile (list, detail, records, calendar, export, training), and counts as unsent work for a sign-out, which warns as it does for a save.
- S4. An edit that in the end cannot be applied is told to the user, once, also after a reload; never dropped in silence.

## Decisions (agent-owned)

- D1. No new features. Texts only for the notice of S4, in every language. No change to Firestore rules, paths or document formats. Values already held on devices are still read and sent.
- D2. A held edit lies under a key of its own, as held removals do: a tab of the production version never reads it. Every discard erases it and it ends with its session.
- D3. An edit is always sent as an update, never as a save: it cannot bring back an item deleted elsewhere. Then it is told as not applied (S4).
- D4. An edit that waited asks the server first. It is sent if the server still has a version this device knew when the edit was made. If the item was changed elsewhere since, that change stays and the edit is told as not applied: neither side is lost in silence. An edit made with the account ready goes to Firestore at once, as today.
- D5. Of two edits of one item on this device, in any tab, the last wins. A removal made here beats every edit held before it, and an edit of an item being removed is refused, as today. This also closes the rest of finding 1 in durable-removals.md L3: an edit waiting in a stalled page can no longer overwrite a change made elsewhere.
- D6. One mechanism with src/shared/application/createdItems.ts and heldRemovals.ts. Contacts, blocked people, My body and muscle corrections do not change behavior.
- D7. Every flaw is reproduced first, through the real adapters over deviceFirestore.ts, then in Chrome over the emulator.

## Tasks

- [x] T1 (S2-S4, D1-D7) Durable edits in the three features, with the notice. Route: worker, test-first; risk 1 and 3, own commit. Commit: see L2
- [ ] T2 Independent verify, native review, pruebas, evidence at phone size, PR. Route: parent. Evidence:

## Log

- L1: The user's request is in S2, verbatim. Before "Mis ejercicios" (muscle-map.md T4b).
- L2 (2026-12-24): T1 by gentle-ai-worker, test-first; reviewed by the parent.
  - Reproduced on 3db0feb: 103 of 132 adapter tests, 17 of 18 App tests and 9 of 10 in Chrome failed; in Chrome the server kept the old version after closing the app, in the three features.
  - Design: `heldEdits.ts` keeps edits under `workoutEdits`, `routineEdits` and `historyEdits`; `unmadeEdits.ts` keeps the notices of S4 under `unmade...Edits`; the question to the server moved to `serverQuestions.ts`, shared with removals. An edit of a save still held stays with that save. An edit made with the account ready goes at once, as before, and leaves a record until it is answered, so that a refusal after closing the app is told.
  - Notice (Saved, Timer, Routines and History, until dismissed): "We couldn't save your changes to X: it was changed elsewhere meanwhile, and that version stays. Check it, and edit it again if needed.", or it was deleted elsewhere, or the server refused them; also in Spanish.
  - Random sequences, 1,800 per cell, usual and mostly stalled. Edits lost silently: production 21 and 705, two new tabs 0 and 0, a new tab next to a production one 15 and 333. Told as not applied: 66 and 30; 87 and 117; 87 and 96. Told though applied: 0 and 0; 0 and 3; 0 and 6. Changes elsewhere overwritten: 174 and 54; 159 and 39; 162 and 51, nearly all by edits made with the account ready, as before. Contacts, blocked people, My body and muscle corrections: 1,200 sequences alike.
  - Open: an edit made just before closing and then deleted elsewhere may be told as not saved; a change elsewhere between the server's answer and the write can be overwritten; a production tab that signs out drops held edits, and only a new tab still open says so.
  - Mutations: 63, one survivor whose check others repeat. Checks: vp check clean; unit 2954/2954; e2e 76/76; emulator e2e 95/95. No existing assertion changed.
  - Not proven: a phone; a real production build next to this one; storage full.
