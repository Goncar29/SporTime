# Removals that last in saved workouts, routines and history

Objective: a saved workout, a routine or a history session removed while the connection is stalled at start-up stays removed. Follow-up of silent-data-loss.md (S2.2 there, audit in L5).
Branch: fix/durable-removals, from main at b4ed40b (the version in production).

## Specs

- S1. User, standing rule: "cuando veas que los test salen en verdes no confies, hay que tener evidencia de que todo salga correctamente".
- S2. The agent reported, and the user accepted as a separate PR before "Mis ejercicios" ("vamos por el pr aparte como dices"): in saved workouts, routines and history, "si borrás algo con la conexión trabada y cerrás la app, vuelve a aparecer".
- S3. A removal held on the device is not lost by closing the app, is sent by itself once possible, hides the item meanwhile wherever it is listed or counted, and counts as unsent work for a sign-out, which warns as it does for a save.

## Decisions (agent-owned)

- D1. No new features, texts only if a notice needs one, no change to Firestore rules, paths or document formats. Values already held on devices are still read and sent.
- D2. A held removal is an explicit marker under a key of its own, as in contacts, blocked people and My body: a tab of the production version never reads it. Every discard erases it, and it ends with its session.
- D3. In doubt, the item stays. A removal that waited asks the server first and is dropped if the item is gone or was changed elsewhere since; a removal made with the account ready goes to Firestore as today.
- D4. Ids are never reused here, unlike a body day, so a removal need not give way to a new item. It must still beat a held save or edit of the same item made before it, on any tab, and nothing may bring the item back: not `updateDoc`, not a followed edit, not receiving the same routine again.
- D5. Removing a received routine also removes its inbox copy, in one write, as today (sportime-v1.md L64 A1). While that removal is held, the routine is neither listed nor received again.
- D6. One mechanism with src/shared/application/heldRemovals.ts where it fits; contacts, blocked people, My body and muscle corrections do not change behavior.
- D7. Every flaw is reproduced first, through the real adapters over deviceFirestore.ts, then in Chrome over the emulator.

## Tasks

- [ ] T1 (S2, S3, D1-D7) Durable removals in the three features. Route: worker, test-first; risk 1 and 3, own commit. Commit:
- [ ] T2 Independent verify, native review, pruebas, evidence at phone size, PR. Route: parent. Evidence:

## Log

- L1 (2026-12-24): "continuemos", after "vamos por el pr aparte como dices". Known limits accepted in silent-data-loss.md (L5-L11) hold here too: the same change made again elsewhere cannot be told apart, and tabs of an older version know nothing of held removals.
