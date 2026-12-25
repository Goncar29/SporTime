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

- [x] T1 (S2, S3, D1-D7) Durable removals in the three features. Route: worker, test-first; risk 1 and 3, own commit. Commit: see L2
- [x] T2 Independent verify, native review, pruebas, evidence at phone size, PR. Route: parent. Evidence: see L3-L5

## Log

- L1 (2026-12-24): "continuemos", after "vamos por el pr aparte como dices". Known limits accepted in silent-data-loss.md (L5-L11) hold here too: the same change made again elsewhere cannot be told apart, and tabs of an older version know nothing of held removals.
- L2 (2026-12-24): T1 by gentle-ai-worker, test-first; reviewed by the parent.
  - Reproduced on b4ed40b: 92 of 140 new adapter and App tests failed, S2 in the three features, also in Chrome over the emulator.
  - Design: `createdItems.ts` holds the create, edit and remove logic the three adapters shared, over the engine of heldRemovals.ts; removals under `workoutRemovals`, `routineRemovals` and `historyRemovals`. A removal keeps every version this page showed, held or edited, and one that waited is made only if the server still has one of them. An edit of an item being removed is refused as deleted. Another open tab sends a removal it hears of after about 1 s. Lists read as many more items as removals are held, so Show more and "last 100" stay right.
  - Random sequences, 1,800 per column, for production, two new tabs, and a new tab next to a production one: removals that came back 17, 0 and 7; edits lost 13 in each; edits after a removal lost silently 14, 0 and 18; later edits elsewhere deleted 52, 51 and 52; changes never settled 20, 0 and 21; items lost without being removed, none. The 18 are edits made in the production tab within milliseconds of a removal.
  - Accepted: an edit made elsewhere before the removal and not seen here keeps the item; a removal made with the account ready goes to Firestore's own queue, as before, and may delete a later edit from another device.
  - Mutations: 47, all caught in the end. Contacts, blocked people and My body: 900 sequences alike before and after. No existing assertion changed.
  - Checks: vp check clean; unit 2761/2761; e2e 76/76; emulator e2e 85/85.
  - Not proven: a phone; a real production build next to this one; storage full.
- L3 (2026-12-24): Independent verify (gentle-ai-verify, at 9441760, own probes): fit for release; S1-S3 hold and no item was lost that nobody removed. In 4,200 random two-tab sequences removed items came back 22 times (production: 341), later edits elsewhere were deleted 2 times by a removal that waited (51), and no edit after a removal was lost silently (44). Findings, all low or cosmetic:
  1. An edit still in a stalled page's Firestore when its item is removed there was told as failed once another tab had sent the removal. Fixed by the parent, test first, in the three features. Left: if a third party changed the item meanwhile, that old edit still overwrites the change and the item stays.
  2. A held save edited within milliseconds of its hand-over, then removed on a later stalled visit, can return in its older version. Accepted, not worse than before.
  3. Show more may appear once with nothing left. Accepted.
  4. The inbox copy of a received routine stays until the next page load when its removal gives way. Accepted.
- L4 (2026-12-24): Native review (risk, resilience, reliability): approved, no blocking finding. The whole range exceeds its size, so it reviewed a review-only commit with exactly this branch's production code at 186dd74 (21 files) and none of its tests; hence its advisory that the candidate has no tests. The others, all narrow, for later: the streak count can be one too high while a held removal is being sent (as in production); an export made just after reconnecting can leave out a session whose removal is then dropped because it was changed elsewhere; L3 finding 4.
- L5 (2026-12-24): On hosting:pruebas (index-DfmTWCKR.js, same as the local build), Brave at 390x844 on a temporary profile the user signed in, deleted afterwards, against the real Firestore: 19 of 19 checks. For each feature, an item made on a page whose calls hang, sent by another tab and removed on that page is hidden at once, held on the device, and gone for good after closing, reopening and reloading; the user's own 1 workout, 4 routines and 9 sessions were the same before and after. Signing out with a removal held warns, and the other tab says it was lost. Full suites on 186dd74: unit 2764, e2e 76/76, emulator e2e 85/85. Not proven: a phone.
  - Noted for later: an edit in the same situation is still lost if the app is closed, as in production (the 13 of L2).
- L6 (2026-12-24): The user merged #52 (3db0feb) after green CI. hosting:live serves index-DfmTWCKR.js, its 105 files identical to the build of main, and loads at 390x844 without errors. The edits noted in L5 follow in durable-edits.md.
