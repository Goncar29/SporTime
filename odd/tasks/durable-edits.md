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
- D8. Once Firestore's own cache has an edit, this device keeps nothing of it: its queue carries it, as for every other write and as in production. So an edit made with the account ready leaves no record. A refusal that comes after the page closed is then not told, as in production: an accepted limit of S4, because the record that would tell it made older edits come back over newer ones (L3, A).
- D7. Every flaw is reproduced first, through the real adapters over deviceFirestore.ts, then in Chrome over the emulator.

## Tasks

- [x] T1 (S2-S4, D1-D7) Durable edits in the three features, with the notice. Route: worker, test-first; risk 1 and 3, own commit. Commit: see L2
- [x] T1b (S4, D4, D5, D8, from L3) Fix findings A-E of the verify. Route: the same worker, test-first; risk 1, own commit. Commit: see L4
- [x] T1c (S4, from L6) Look into the review's three code findings, test first, and fix those that reproduce. Commit: see L8
- [x] T1d (S3, S4, D4-D6, from L10) Fix F1-F3 of the third verify. Route: parent inline, test-first; risk 1, one commit each. Commit: 8cf4e67 (F2, F3) and the one that holds L11 (F1)
- [x] T2 Independent verify, native review, pruebas, evidence at phone size, PR. Route: parent. Evidence: L12, L13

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
- L3 (2026-12-24): Independent verify (gentle-ai-verify, at 73c3b05): not fit for release. The ordinary case holds: 4,320 paired sequences like production. D3 holds, and no change is left unsettled. Worse than production, reproduced in the three features:
  - A (medium): the record left by an edit already given to Firestore resends it over a newer change, when that change returns the item to a version known here.
  - B (medium): a save edited while held reaches Firestore, and a second tab or a page closed in between still finds it held; the next edit is refused as "changed elsewhere", though nobody else changed it.
  - C (medium, narrow): two edits in a row of a held session, already on the server and changed elsewhere: History ignores the refusal of the first as superseded, and the second counts as done. Nothing is told.
  - D (low): with the record of A, an item the user deletes in another tab is told as an edit lost.
  - E (low): with that record and a server that never answers, a sign-out warns with nothing unsent.
  - Also in production: signing out erases a notice not seen. Accepted.
    A, D and E come from the record of edits made with the account ready, which D4 did not ask for. The parent removes it: D8.
- L4 (2026-12-24): T1b by gentle-ai-worker, test-first; reviewed by the parent. The verifier's 12 tests failed first and pass now, and E, D8 and C on the History screen had their own RED, D8 and B in Chrome too.
  - The record of edits already given is gone (D8): heldEdits.ts went from 496 to 382 lines. An edit leaves the device once Firestore's cache has it; one made with the account ready is only announced to the open tabs. The versions this device made itself now count as known (B). The last edit of an item is the one whose end is told (C).
  - Found and fixed on the way: on a stalled page, editing one item hid the others; an edit taken over by another tab could stay unsettled.
  - Random sequences, usual and mostly stalled. Edits lost silently: production 15 and 710, two new tabs 0 and 3 (the limit of D8), a new tab next to a production one 9 and 345. False notices: production 0 and 0, two new tabs 0 and 0, next to a production tab 12 and 66: an edit made there while the new tab is stalled looks like another device's. One tab, 1,800 sequences: none lost, none false.
  - Mutations: 41, all caught. Checks: vp check clean; unit 3000/3000; e2e 76/76; emulator e2e 96/96. No assertion of 3db0feb changed.
- L5 (2026-12-25): Second independent verify, at 97f7066: fit for release; A-E are gone, 160 of 160 two-tab runs right in each feature, 3,240 pairs of the ordinary case like production, and closing the page at 135 points while sending never lost the edit. In 1,800 mixed sequences with two new tabs no last edit was lost silently (production 18); 12 were when the item was deleted elsewhere (52), the limit of D8. Changes elsewhere overwritten: 254 against 235, mostly by edits made with the account ready, as before. Accepted, all low and within milliseconds or one round trip: an edit made in a stalled tab before it hears of one in another tab is refused, and told; a page closed between giving an edit and dropping it may give a false notice, or send it again over an exact change back; a waiting edit can overwrite a change made between the server's answer and the write; a waiting edit refused during a sign-out is not told, as in production.
- L6 (2026-12-25): Native review (risk, resilience, reliability) of exactly this branch's production code at 97f7066, without the tests as the whole exceeds its size: approved, no blocking finding. Three advisories about the code, not yet reproduced (T1c):
  - R3-001, heldEdits.ts:256: a held edit counts as made when the local cache equals it, without asking the server. An item put back as it was (A, B, A) before the account is ready, and changed elsewhere meanwhile, would drop the edit without a word. Suggested: take that shortcut only when the edited version is already in `was`, where `give` puts it.
  - R4, serverQuestions.ts:57: a question the server refuses for good (permission-denied) is asked again forever and the user is never told.
  - R4, heldEdits.ts:196: an edit the device could not store is settled as if another tab had taken it.
    Its fourth advisory, that there are no tests, is due to the split.
- L7 (2026-12-25): PAUSED by the user: "guarda en engram seguiremos en otro momento". hosting:pruebas serves this branch (index-DJAIh7QN.js). Live is untouched (3db0feb). No PR yet. Resume at T1c, then T2: a short verify of T1c, pruebas again, evidence at phone size with the user signed in, PR.
- L8 (2026-12-25): T1c by gentle-ai-worker, test-first; reviewed by the parent. Each advisory of L6 had a failing test through the real adapters first.
  - R3-001, reproduced in the three features: an item put back as it was before the account was ready, and changed on another device meanwhile, was dropped as made. The parent's suggestion alone would not fix it, since `was` held the version shown; `hold` now leaves the edited version out of `was`, so the cache shortcut is taken only once some tab gave it to Firestore.
  - Questions refused for good, reproduced for edits and removals (asked again forever, nothing settled): any error but a lost connection is not asked again. An edit then ends as refused, to its caller or as the S4 notice; a removal goes to Firestore, as in production, and its answer is told. Lost connections are still retried.
  - An edit not stored: storage full or blocked does not reproduce (the store keeps it in memory, localStorageOutboxStore.ts:118); after a sign-out in another tab it did, and the edit was told as made without being sent. It now goes to Firestore at once, as in production.
  - Mutations: 10, all caught. 200 random sequences per feature: edits lost silently with two new tabs 10 before, 0 now; next to a production tab 5 and 4; false notices and unsettled changes unchanged. No test changed, 22 added.
  - Checks: vp check clean; unit 3022/3022; e2e 76/76; emulator e2e 96/96.
  - To look at in the next verify: `resource-exhausted` (quota) now counts as refused for good, though it may pass; and a removal whose read is refused for good may delete a change made elsewhere, as production does.
- L9 (2026-12-25): PAUSED: the user restarts the PC. Next, in order: a short independent verify of T1c (L8), deploy to hosting:pruebas again and check the bundle, evidence at phone size with the user signed in on a temporary Brave profile, PR; after the user's merge, deploy live and compare every file; then muscle-map.md T4b ("Mis ejercicios").
- L10 (2026-12-25): Third independent verify, of T1c at 097d3ca: not fit for release, with every test green. Reproduced in the three features:
  - F1 (high): leaving the edited version out of `was` made the next change forget what the server has. Before the account is ready, an unchanged save (or 2, 1) followed by an edit was refused as "changed elsewhere", and followed by a removal it said done and the item came back. Neither production nor ecd7bd7 does it.
  - F2 (high): a removal whose question was refused deleted a newer version made elsewhere, also a block and a body day (against D6). L8 was wrong: production asks again and keeps the newer version.
  - F3 (medium): errors that may pass, such as a quota, ended a held edit. Told, but lost.
    The native review of T1c (ecd7bd7..097d3ca) found F2 and F3 too (R4-001).
- L11 (2026-12-25): T1d by the parent, each with a failing test through the real adapters first.
  - F2, F3: only errors that asking again would repeat (`permission-denied`, `failed-precondition`, `invalid-argument`, `out-of-range`, `unimplemented`, `data-loss`) end an edit; any other is asked again. heldRemovals.ts is again as at ecd7bd7: a removal is asked about until the server answers, whatever the error. Accepted, as in production: one refused for good is never told. The review approved the correction (8cf4e67); unit 3037/3037.
  - F1: a held edit says itself whether it may have been given to Firestore (`given`), and `was` keeps every known version.
- L12 (2026-12-25): Fourth independent verify, at 676b87a: fit for release; F1-F3 are gone, with no regression against ecd7bd7. 288 of 288 F1 sequences right (production 282, 097d3ca 36); no newer version deleted under any error code, in the five features; one new tab, nothing changed elsewhere, 7,578 random sequences: none lost, none false. Edits lost silently with a change elsewhere, usual and mostly stalled: production 43 and 93, now 8 and 6 (deleted elsewhere, D8). 21 mutations run of 44: the one real gap (`given` in `give`) and the untested permanent codes now have tests; the other 23 did not run.
  - Accepted, low: with the save of an item still held, putting it back as it was while another device changes it says done and tells nothing; the change elsewhere stays. Production overwrites that change.
  - Accepted, low, from reading only: an edit held while Firestore's client is terminated ends as refused, and is told.
  - Native review of 676b87a alone: approved, no findings.
  - The emulator suite failed once in signOut.spec.ts:211, 2 of 13 runs: it reloads offline without waiting for the service worker, and Chrome showed its own offline page. It waits now (33891eb): 40 of 40.
- L13 (2026-12-25): On f500b94: native review of 097d3ca..f500b94 approved, no findings; emulator e2e 96/96 (on 33891eb, before two more unit tests); unit 3040/3040 and e2e 76/76 on 676b87a.
  - hosting:pruebas serves it (index-Bate71Rb.js, 106 files identical to the build). Brave at 390x844 on a temporary profile the user signed in, deleted afterwards, against the real Firestore: 13 of 13. In each of the three features, on a page whose calls hang: an edit survives closing and reaches the server; put back as it was and edited again, the last edit is made and nothing is told; put back and removed, it stays removed; changed elsewhere meanwhile, that version stays and the edit is told once. The user's own 1 workout, 4 routines and 9 sessions were the same before and after. Not proven: a phone.
- L14 (2026-12-25): The user merged #53 (a0125e1) after green CI. hosting:live serves index-Bate71Rb.js, its 106 files identical to the build of main and to what was tried on pruebas, and loads at 390x844 without errors.
