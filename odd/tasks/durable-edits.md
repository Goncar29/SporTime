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

- [ ] T1 (S2-S4, D1-D7) Durable edits in the three features, with the notice. Route: worker, test-first; risk 1 and 3, own commit. Commit:
- [ ] T2 Independent verify, native review, pruebas, evidence at phone size, PR. Route: parent. Evidence:

## Log

- L1: The user's request is in S2, verbatim. Before "Mis ejercicios" (muscle-map.md T4b).
