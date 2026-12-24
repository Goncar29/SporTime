# No silent data loss in contacts, blocked people, My body and history

Objective: fix in the features already in production the data-loss flaws found while building muscle corrections (muscle-map.md, D12, L13-L15).
Branch: fix/silent-data-loss, from main at 8bae6d9.
Status (2026-12-24): T1-T2d done, on hosting:pruebas, PR open; see L13. Live hosting is untouched.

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

- [x] T1 (S2.1, S2.5, D2) Failed reads in the shared list and outbox; history edits held for the other tabs. Audit every other live list and every other write in main.tsx for the same two flaws. Route: worker, test-first; risk 1, own commit. Commit: see L2
- [x] T2 (S2.2-S2.4, D3, D4) Durable removals in contacts, blocked people and My body; My body's late refusals and writes after a discard. Audit removals in saved workouts, routines and history. Route: worker after T1, test-first; risk 1, own commit. Commit: see L5
- [x] T2b (from L3) An edit of an item still held from an earlier visit is followed until it is sent, so "Sign out anyway" in another tab says it was lost (workouts, routines, history); items held here before the first answer never count as the whole history for a record. Route: worker after T2, test-first. Commit: see L7
- [x] T2c (S2.2, S2.3, D4, from L6) Fix what the independent verify found in T2: a false refused-day notice, and a held removal that deletes a later save. Route: worker after T2b, test-first; risk 1, own commit. Commit: see L8
- [x] T2d (S2.2, D4, from L9) A held removal never deletes a day saved later elsewhere, also when nothing was known of it; a removal another tab sent settles; nothing held, nothing to wait for. Route: worker, test-first; risk 1, own commit. Commit: see L10
- [x] T3 Reviews, independent verify, pruebas, evidence at phone size, PR. Route: parent. Evidence: see L11-L13

## Log

- L1 (2026-12-23): Opened from the findings recorded in muscle-map.md L13-L15 and in the reports of T4a2 and T4a2b. PR #50 was merged (8bae6d9, same tree as the tested 24ab5f7) and hosting:live deployed; the live bundle has the correction texts and the hammer fix, and no fake auth.
- L2 (2026-12-23): T1 by gentle-ai-worker, test-first. S2.1 and S2.5 done; nothing of T2 started.
  - S2.1 reproduced with the real App, adapters and outboxes over `deviceFirestore.ts` (now with the queries, updates and lasting read failures these features need), in `src/app/FailedReads.test.tsx`. What the user lost, after any save, once the failure notice had gone:
    - Contacts, blocked people, My body: the new item showed for a moment and vanished. If the read failed before its first answer, the list was then empty ("No entries yet" in My body). A person just blocked was offered to be blocked again.
    - History: a session just finished vanished once sent; a deleted one stayed listed; an edited one showed its old values under "Changes saved.".
    - Saved workouts and routines had it as well (found in the audit; not in S2).
    - Nothing was lost on the server: it was the screen that lied, until a reload.
  - Fix, in the shared code: the outbox tells what it knows after a failure as `"unread"` (`ListNews`, liveList.ts), and any change made here (save, edit, removal, or a held write being sent) starts one new read. `useLiveList` and `useNewestList` keep the failure until a read answers, show the unread items with it, and stay loading while a read is tried again. The contacts, blocked and body adapters pass the news on. Adding a contact no longer takes unread items for the whole list. A failed page of a long list no longer hides a bigger one that answered.
  - S2.5: the edit was already guarded, so a normal sign-out waits for it and warns. What was missing: after "Sign out anyway" in one tab, the other tab dropped an unsent edit and went to sign-in without a word. main.tsx now follows it with `confirming`, and the tab says "Couldn't save: you signed out in another tab.".
  - RED: 19 App tests, 10 shared tests and 1 emulator test, each on the code without its fix. The two App tests added later (a repeated contact, a held block) had no RED run; mutations check them.
  - Mutations: 17 in all, every one caught and restored. Two survived at first (the held item in `useNewestList`, the blocked adapter dropping the news) and led to stronger tests.
  - Differential: the shared tests as they were on main pass on the new code, and 400 random sequences without failures give the same news, reads, writes and renders on both versions. No existing assertion was changed; helpers in the two hook tests gained options.
  - Checks: vp check clean; unit 2399/2399; e2e 76/76; emulator e2e 69/69. An earlier emulator run ended 67/69 with ENOENT on Playwright's trace files, because the worker ran the other e2e suite at the same time in the same `test-results/`; run alone, it passed.
  - Audit, reported from reading the code and not changed:
    - FindByEmailSwitch.tsx:41 and ShareContactScreen.tsx:54 clear a failed read when the switch is changed, and nothing reads it again until the screen is reopened: the switch may show the old value without a notice. One document, no outbox, so the shared fix does not cover it.
    - `update` of a workout, routine or session still held from an earlier visit settles at once (`if (!sent) return`), so "Sign out anyway" elsewhere drops it without a notice. Same for any write held from an earlier visit.
    - Before the first answer, held items are still shown alone, by design. TrainingScreen.tsx:137 takes them for the whole history, so it may celebrate a record that is not one; adding a contact may miss a repeated one or the limit of 50.
    - History, Saved and Routines have no "Try again": they read again when something is changed, or History when it is reopened.
    - receiveInbox.ts: after its read or the blocked list's fails, nothing is received until the next page load, by design. A copy the user deletes (`discard`) is not followed by `confirming`; if lost, it only shows again.
    - A page asked for with Show more whose read fails while the smaller one stays live: the next news of the smaller one clears the notice, and Show more does nothing until something is changed here.
    - Muscle corrections are untouched: their adapter reads Firestore itself and tells who answered, which the shared code does not, so nothing there was redundant.
  - Not proven: a listener failing in a real browser (the emulator tests do not make one fail); a phone.
- L3 (2026-12-23): The parent reviewed the T1 diff (outbox, both list hooks, the three adapters, main.tsx) and committed it. The user asked to save the progress and continue another time: "cuando termine revisa el resultado y guarda el progreso, continuaremos en otro momento".
  - Checks on T1: vp check passes; unit tests 2399/2399 with no unhandled errors; e2e 76/76; emulator e2e 69/69. 17 mutations, all caught in the end. Rules unchanged.
  - Not done yet for T1: native review, independent verify, and a try in a real browser with a listener that fails. They belong to T3.
  - Next, in this order:
    1. T2, as written. Its audit should also cover the removals and edits listed in L2 as "Reported", above all: editing an item still held from an earlier visit settles at once (firestoreWorkoutLibrary.ts:131, firestoreRoutineLibrary.ts:180, firestoreHistoryLog.ts:170), so "Sign out anyway" in another tab drops it without a word.
    2. Decide which other "Reported" rows of L2 to fix here. Suggested: that one, and held items passing for the whole list before the first answer (TrainingScreen.tsx:137 can celebrate a false record). The rest can wait.
    3. T3, then muscle map T4b.
- L4 (2026-12-23): The user resumed: "continuemos". The parent took L3's suggestion: those two rows are fixed here as T2b, and the other reported rows of L2 wait. T2 goes to a worker; it reports what it finds of T2b but leaves it alone.
- L5 (2026-12-23): T2 by gentle-ai-worker, test-first; reviewed by the parent.
  - Reproduced on the code before it: S2.2 in the three features (also in the App and in Chrome) and S2.3. S2.4 did not reproduce by itself, because a refusal was recorded only while the day was still held and a discard empties that queue first; fixing S2.3 makes it real (the test failed with only that fix), so its guard came with S2.3.
  - Design: `heldRemovals.ts`, one mechanism for the three, with My body's versions moved into it; the outbox gained two optional hooks no other caller uses. A removal is held under a key of its own (`contactRemovals`, `blockedRemovals`, `bodyRemovals`), which the production version never reads, so it cannot drop it or take it for a save. That version does not erase those keys when it signs out either, so each removal notes the last sign-out before it and is ignored after a later one. An unblock that waited asks the server first and is dropped when the block is gone or differs; offline it keeps waiting. A person whose unblock is only held stays blocked for the inbox.
  - Still possible: a waiting unblock removes a block made again on another device with the same name and email (a block stores no date); an unblock made offline with the account ready goes in Firestore's own queue, as before; a production-version tab that unblocks and blocks again while a new tab holds an unblock; two tabs acting within the milliseconds a removal takes to reach the shared cache (a race left open). Contacts and My body: the last write to arrive wins.
  - Mutations: 41, one survives (comparing a cached day by its values; production's tests did not catch it either). Old and new outbox: 500 random sequences alike. No existing assertion changed.
  - Checks: vp check clean; unit 2479/2480, the other being "stops adding exercises at 150", over its 5 s limit on this machine also before T2 (6.2 s alone, it passes); e2e 76/76; emulator e2e 72/72. The browser suites need TMPDIR=/tmp here.
  - Audit, reproduced and not fixed: S2.2 also loses removals in saved workouts, routines and history (firestoreWorkoutLibrary.ts, firestoreRoutineLibrary.ts, firestoreHistoryLog.ts, `remove`). Outside S2, so it is the user's decision. From reading only: firestoreInboxReader.ts and firestoreDirectoryListing.ts delete the same way.
  - Not proven: a phone; a real production build next to this one; a day already in Firestore's queue when the app closes and refused on the next visit gives no notice.
- L6 (2026-12-23): Independent verify of T1 and T2 (gentle-ai-verify, at cb87a0f, with its own probes). S2.1-S2.5 hold; 1400 random two-tab sequences with pauses lost nothing, where the version before loses 37; workouts, routines, history and muscle corrections behave as before in 500 sequences each. A server that never answers does not lose or hide a new block: it is held, listed and applied to the inbox at once, and sent after about 10 s. The sign-out does not hang. Two regressions of T2 and four lesser findings:
  1. A day held from an earlier visit and handed over by one tab, then saved again or removed in another: if the server refuses the old write, the first tab says the day could not be saved, though the new one was. Fix in T2c: a day handed over leaves a mark on the device; any later change of that day in any tab, and a discard, takes the mark away, and a refusal is told only while its own mark is there. This covers 6 too.
  2. A stalled new tab removes a day (or unblocks someone); a tab of the production version saves it again and sends it; reopened, the new version deletes the later save. Fix in T2c: a removal found next to a save is erased for good, not only hidden; and a removal of a day that waited first asks the server, as an unblock does, and is dropped when the day has other values.
  3. Another account's sign-out on this device drops the held removals of this one: the item comes back. Accepted: rare, and in the safe direction.
  4. A held day already in Firestore's queue when the app closes, refused on the next visit, still gives no notice. The same in production. Accepted, noted.
  5. With the storage full, a removal held only in memory can undo a block made in another tab. Accepted: it cannot be told to the other tab.
  6. After a discard and a new save, the late refusal of an older day is still written. Covered by 1.
- L7 (2026-12-23): T2b by gentle-ai-worker, test-first; reviewed by the parent.
  - An edit of an item held from an earlier visit settles with the server's answer to its own version (`follow` in outbox.ts), so "Sign out anyway" elsewhere says it was lost, and a refusal is told. Also fixed, found on the way and reproduced in the three features: when another tab handed over the old version first, the edit never reached the server; it is now sent as an update.
  - The history says "beforeAnswer" with what it tells before its first answer; TrainingScreen shows and celebrates records only once its read answered and has not failed since. No other list says it.
  - RED: 15 of 21 adapter tests, 5 App tests, 3 in TrainingScreen, 2 in useLiveList, 12 outbox races against a simple version, and the emulator test in Chrome. Mutations: 37, all caught in the end. Old and new outbox: 496 of 500 random sequences alike, 4 differ only in the developer log.
  - Changed as authorized: three tests that awaited `update` of a held item, which was the flaw; only how they wait.
  - Checks: vp check clean; unit 2533/2533; e2e 76/76; emulator e2e 73/73.
  - Still possible: if another tab sends the held edit first, a later sign-out there says "Couldn't save" though it was saved; an edit refused while the save of the same page is being sent is only logged; an incomplete offline cache counts as an answer, so a false record is possible there.
- L8 (2026-12-23): T2c by gentle-ai-worker, test-first (RED for each rule on the T2 code); reviewed by the parent.
  - Each hand-over of a held day leaves its own mark (`sportime.outbox.bodyHanded`); any later change or a discard takes it away, and a refusal is told only while it is there. A removal seen next to a save, or told of a save by a storage event, is erased for good. My body asks the server before a removal that waited, outside the send queue, and tries again by itself (1 s doubling to 30 s, or once online); unblocks do too, so they no longer need the inbox to be read.
  - Random two-tab sequences, 900 per cell: two new tabs lose nothing. A new tab next to a production one loses 12 saves and 30 removals, against 25-26 and 53 for two production tabs.
  - One precondition of bodyLogDurability.test.ts changed, agreed with the parent: it now expects exactly one mark per day handed over instead of an empty storage.
  - Mutations: 43, all caught in the end. Checks: vp check clean; unit 2579/2579; e2e 76/76; emulator e2e 76/76.
  - Still undecidable: the same values saved again on another device; a contact added again elsewhere while its removal is held (contacts never ask the server); a removal made in a production tab may still leave a false notice.
- L9 (2026-12-23): Second independent verify (gentle-ai-verify, at bd75b4c). S2.1, S2.3-S2.5, T2b and the records hold; two new tabs lost no block and no save in 950 random sequences, where 8bae6d9 loses 21; the retries stop after a sign-out, a discard or an account switch. Findings:
  1. Loses data, not in 8bae6d9: a day saved and removed during a stalled start, or held from an earlier visit and removed then; another device saves that day; reopened, this one deletes it, because Firestore had told nothing and the removal knows no version to compare. Fix in T2d: the removal keeps when it was made, and when no version was known it is dropped if the server's `updatedAt` is later.
  2. Block and unblock someone during a stalled start while another device blocks them with the same name and email: the unblock wins. Accepted, as in L5: a block stores no date and D1 forbids changing the documents.
  3. A removal another tab sent never settles in the tab that made it, so a later sign-out elsewhere says "Couldn't save" falsely. Fix in T2d.
  4. Within milliseconds, a late event of an earlier save erases a removal: the item stays. Accepted, safe direction.
  5. `flushNow` waits for a question even with nothing held. Fix in T2d.
- L10 (2026-12-23): T2d by gentle-ai-worker, test-first (12 tests failed first); reviewed by the parent.
  - A removal keeps when it was made; with no version known, a day whose `updatedAt` is later stays. A removal another tab sent or replaced settles; one discarded by a sign-out or a deletion elsewhere does not, which is how the user is told.
  - Another device saving other values while a stalled page is closed: 154 of 194 days lost at bd75b4c, 0 of 194 now, 0 in 8bae6d9. The same values: 45, 16 and 0 of 45. Two new tabs lose no save; in the runs without pauses 20 of 900 removals come back (8bae6d9: 38 removals and 12 saves). A device clock running early can still delete a later save, only when no version was known.
  - Mutations: 21, all caught in the end. Checks: vp check clean; unit 2602/2602; e2e 76/76; emulator e2e 78/78. No existing assertion changed.
  - Tried and reverted by the parent: dropping an unblock that does not know which block it undoes. The Blocked screen only lists blocks this device knows, so a user cannot make one, and seven S2.2 tests rely on it. The worker's random runs, which unblock blindly, lose renamed blocks that way (46 of 124).
- L11 (2026-12-23): Final independent verify, at 3be7505: fit for release as far as it can tell; findings 1, 3 and 5 of L9 are gone and no save or block is lost in its random sequences. Two new minor ones, accepted: a removed contact that another offline tab took into Firestore's queue is counted as done in the first tab, so after "Sign out anyway" only the tab that signs out warns of it; and a removal discarded within milliseconds of a deletion elsewhere that then fails is counted as done. Full suites on 3be7505: unit 2602, e2e 76/76, emulator e2e 78/78.
- L12 (2026-12-24): Native review of T2c and T2d together (2e1e3b7..3be7505; risk, resilience, reliability): approved, no blocking finding. T1, T2 and T2b had the parent's review and the independent verifies only: all of them together exceed the native review's size. Advisory, for later: with more than 100 held days handed over before the server answers, the refusals of the oldest are not told (two lenses); a fast device clock (L10); a contact's removal taken over by another offline tab counts as done (L11).
- L13 (2026-12-24): On hosting:pruebas (index-D9Z2x5i5.js, same as the local build), Brave at 390x844 on a temporary profile the user signed in, deleted afterwards, against the real Firestore. 12 of 12 checks passed, with screenshots: a day of My body deleted while the calls to the server hang is hidden, held on the device, and stays deleted after closing and reopening the app and one more reload; a save after a held removal wins; "Sign out" with a removal held warns, and "Cerrar sesión igual" makes the other tab say "No se pudo guardar: se cerró la sesión en otra pestaña.". The test days were removed; the user's own data was not touched. Contacts and blocked people were not tried there, only in Chrome over the emulator. Not proven: a physical phone, a listener that fails in a real browser.
  - Left for the user to decide: the same flaw of S2.2 in saved workouts, routines and history (L5), as a separate change.
