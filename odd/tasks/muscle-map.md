# Muscle map in the session detail

Objective: a front and back body map in a routine session's detail, with each muscle group colored by how many sets of that session worked it, and the muscles of each exercise guessed from its name and correctable by the user.
Branch: feat/muscle-map, from main at 3e053f4. This is feature 9 of the roadmap; feature 7 (routine groups) is PR #47.

## Specs

- S1. User's idea: "mi idea es implemetar con el historial de la seccion de rutinas, asi como tenemos la grafica con los ejercicios de las rutinas mostrando en forma de grafica implementar en la misma seccion cuando veamos la grafica ver algo como un cuerpo humano marcado por secciones divididas de msculos y que estos esten marcados con color segun el ejercicio que se realizo algo como la imagen que esta guardada en la crpeta de descarga con este nombre: WhatsApp Image 2026-12-22 at 12.29.00 PM.jpeg". The reference image shows a dark screen titled "Visualización", with grey front and back bodies whose worked muscles (chest, shoulders, arms, upper back) are red.
- S2. Answers to the decisions form:
  - mapping: "C. Mixto: diccionario automático + corrección desde la pantalla del cuerpo (recomendado)";
  - period: "Una sesión (al abrir el detalle)";
  - color: "Intensidad según cantidad de series (más series, rojo más fuerte)";
  - secondary muscles: "Contarlos a media intensidad";
  - "Tocar un músculo muestra qué ejercicios y cuántas series lo trabajaron": yes.
- S3. Placement (user): "si eso mismo", confirming the agent's proposal of the session detail screen (History → tap a session), below the exercises table.

- S4. Corrections flow, after the agent explained it (correct from the map and from the routine editor, stored by exercise name): "ahh bien me parece perfecto, dime pero no estaria bueno que cuando realices la edicion de ese musculo puedas obtener la opcion de editar todos los demas? en caso de que la app se equivoque? tu que dices que seria lo mejor?". The agent proposed a "Revisar músculos de esta sesión" list and a "Mis ejercicios" list in Profile, and split T4 into two PRs. User: "perfecto vamos por eso".

## Decisions (agent-owned, proposed to the user)

- D1. Drawing: the path data of react-native-body-highlighter (MIT, "Copyright (c) 2022 ELABBASSI Hicham", https://github.com/HichamELBSI/react-native-body-highlighter) is copied into our own React SVG component: male front and back, left and right paths, with no runtime dependency. Its MIT notice is kept next to the copied data. The colors come from the app's theme; the regions not in D2 (head, hair, hands, feet, ankles, knees, neck) stay neutral.
- D2. Muscle groups: chest, deltoids, biceps, triceps, forearms, abs, obliques, trapezius, upper back (lats included), lower back, glutes, quadriceps, hamstrings, adductors, calves; tibialis optional. Each one maps to the source's slugs.
- D3. Each exercise has primary and secondary muscle groups. A primary group gets 1 per set done and a secondary group gets 0.5. The color scale goes from the neutral body color (0) up to the strongest red at the session's highest value, in a few steps. A legend explains the scale. A text list gives the same information for accessibility.
- D4. Dictionary: a bundled ES/EN keyword dictionary for common gym exercises, matched against the normalized name (lowercase, no accents, words). Unknown exercises are listed as "sin músculos asignados" and color nothing.
- D5. Tapping a muscle lists that session's exercises that work it, with their sets, primary or secondary.
- D6. Corrections (second slice): the user can set an exercise's primary and secondary muscles from the map's panel. They are stored per user in Firestore, keyed by the normalized exercise name, and apply to the whole history. This needs new Firestore rules and their tests (risk item 2), so it gets its own commit, its own PR and a verify.

- D8. Storage of corrections (T4a), after the L9 map:
  - Path `users/{uid}/exerciseMuscles/{muscleKey}`, fields exactly `primary` (list), `secondary` (list) and `updatedAt`. A flat document with a natural id, like the body log. "Usar lo detectado por la app" deletes it.
  - A correction needs at least one muscle; no group repeats or sits in both lists; only the 16 known ids. The sheet cannot save with nothing marked, and says why.
  - An exercise whose key is empty ("!!!", emoji only) cannot be corrected: no ✎, and the domain refuses it. The rule bounds the id length loosely, not at 40, because the key can be longer than the name.
  - Reading is lenient: unknown groups are dropped, and a correction left with none counts as no correction.
  - The adapter follows firestoreBodyLog's version/answered logic, NOT firestoreBlockedSenders, whose `has` would silently drop a second edit of the same exercise made offline.
  - HARD deploy order: the Firestore rules go out BEFORE any build of this branch, on pruebas too (it shares the live project). Account deletion reads this collection, so without the rules it is refused midway: contacts and body log already gone, the account still there (review R4-001).
- D9. A correction replaces the guess completely for every session with that key, past and future. One live subscription at App level (like contacts), so the map repaints at once and T4b can share it. While corrections have not loaded, the map uses the guesses.
- D10. Everything that erases or lists user data learns the new collection: account deletion (before blocked; inbox stays last), outbox discard, send before sign-out, the other-tab lock, the fake adapters, the privacy texts, the delete warning and the help texts. The export stays as it is: it covers training history and body log, not app settings or routines.
- D11. UI: one modal with two views, the session's list and the sheet for one exercise. Opened from the list, saving or going back returns to the list; opened from a ✎ on the map, it closes to the map. Native radios per muscle group (Principal / Secundario / No), preset with what applies now.

- D12. No silent loss (from Judgment Day, L13):
  - (a) An edit never starts from a guess that may hide a stored correction. The corrections carry a state: loading, failed, known only from this device's cache, or confirmed by the server. While loading, the sheet waits and says so. After a failure it says the corrections could not be read and offers to try again; nothing can be saved. Known only from the cache (offline), editing works, and when the exercise has no correction here the sheet warns that saving replaces one made on another device. If the stored correction changes while the sheet is open, untouched choices follow it; touched ones stay, with a notice that saving replaces it.
  - (b) A failed live read stays failed until a new subscription answers. A save never counts as a successful read; it triggers a new subscription.
  - (c) "Usar lo detectado por la app" is durable: the removal is held on the device like a save, sent again after a reload, and hides the stored correction meanwhile. An explicit marker says it is a removal, never "a correction with no muscles", so an unreadable held value cannot delete anything.
  - (d) Once the account's local data is discarded, nothing writes to it again: a late refusal is dropped.
  - (e) Every refusal the user has not dismissed is kept on the device, whichever visit it came from.
  - (f) While another tab signs out or deletes the account, the sheet and the list cannot be used, like the rest of the app.
  - (g) muscleKey removes only the accents of Latin letters, not the marks that tell letters apart in other scripts (Japanese, Hindi, Thai). Changed now, while no key is stored. Names that differ only in symbols ("Dips +", "Dips -") still share a key; accepted.
- D13. T4b, "Mis ejercicios" and the routine editor (agent-owned; branch feat/my-exercises from main at a0125e1):
  - No new Firestore path, rule or document format, and no change to how corrections are stored, sent or refused: both places open the existing sheet (D11) over the one live subscription (D9), and keep D12 whole.
  - One entry per muscleKey, as a correction applies to all the names that share it. It shows the name used most recently. Names with an empty key cannot be corrected (D8): they are listed without ✎.
  - "Mis ejercicios" covers all the user's routines and the whole history, not only the newest sessions a screen has loaded. While something is still loading or could not be read, the screen says so: it never passes off a partial list as complete.
  - Each row shows the exercise's muscles as they apply now, primary and secondary, whether the user set them, and ✎. An unrecognised one says so. "Solo los no reconocidos" keeps those with neither a guess nor a correction; with none left, the screen says it. One just corrected leaves the filtered list after the sheet closes, and the focus goes to a sensible place. Alphabetical order in the app's language.
  - Routine editor: the muscles line follows the name as it is typed, without storing anything, and is absent while the name is empty. The sheet corrects by name at once, apart from saving the routine, and closing it loses nothing of the routine being edited.
  - A search box is not included: nobody asked for it.

## Tasks

- [x] T1 (S1, S2, D1, D2, D3) MuscleMap SVG component (front + back) from the copied paths, with the MIT notice and intensity coloring; unit tests. Route: worker, test-first. Commit: see L3
- [x] T2 (S2, D2-D5) Domain: muscle groups, ES/EN dictionary, name normalization, session → per-muscle set weight (primary 1, secondary 0.5), muscle → exercises. Route: worker, test-first. Commit: see L4
- [x] T3 (S2, S3, D3, D5) Session detail integration: the map below the exercises table, legend, tap panel, text list, unassigned exercises, i18n, README, e2e. Route: worker, test-first. Commit: see L5
- [x] T4a1 (S2, S4, D6, D8, D10) Storage: domain, port, Firestore/outbox/fake adapters, rules with rules tests, wiring, account deletion, sign-out, privacy and deletion texts, emulator e2e. Route: worker, test-first; risk 1 and 2, so its own commit and verify. Commit: see L10
- [x] T4a2 (S2, S4, D9, D11) UI: resolver with corrections, ✎ on unassigned exercises and in the muscle panel, the "Músculos de X" sheet, "Revisar músculos de esta sesión", refusals, help topic and README, e2e. Route: worker after T4a1, test-first. Commit: see L12
- [x] T4a2b (S4, D12) Fix the Judgment Day findings. Route: worker, test-first; risk 1, so verify and native review after. Commit: see L14
- [x] T4a2c (D12, L15) Last touches from the reviews and the verify. Route: worker, test-first. Commit: see L16
- [x] T4a3 (S4) Judgment Day over T4a, pruebas (rules need the user's OK first), device check, PR A. Route: parent. Evidence: see L13-L18; merged as #50 and live
- [ ] T4b (S4, D6) PR B: a muscles line with ✎ under each exercise name in the routine editor; "Mis ejercicios" in Profile listing every distinct exercise name from routines and history, with a "Solo los no reconocidos" filter. Route: worker, test-first. Commit:

## Log

- L1 (2026-12-22): The user's request, verbatim: "tengo una idea que podriamos implementar, pero hablemos de como hacerlo porque no es tan sencillo si no me equivoco, mi idea es implemetar con el historial de la seccion de rutinas, asi como tenemos la grafica con los ejercicios de las rutinas mostrando en forma de grafica implementar en la misma seccion cuando veamos la grafica ver algo como un cuerpo humano marcado por secciones divididas de msculos y que estos esten marcados con color segun el ejercicio que se realizo algo como la imagen que esta guardada en la crpeta de descarga con este nombre: WhatsApp Image 2026-12-22 at 12.29.00 PM.jpeg".
- L2 (2026-12-22): Facts and research.
  - Exercise names are free text (`Exercise.name`, src/routines/domain/routine.ts:31), and there is no exercise catalog.
  - SVG research (gentle-ai-explore) compared four sources:
    - react-native-body-highlighter: MIT, curved paths, slugs listed in D2. Chosen.
    - react-muscle-highlighter: a port of it whose LICENSE has no copyright line.
    - react-body-highlighter: polygon shapes, coarser.
    - Open-Muscle-Map: new, and the origin of its shapes is unclear.
    - Wikimedia's "Muscles_front_and_back.svg" was rejected because it is CC BY-SA.
  - The source has no separate lats (they are in upper-back) and a single deltoid region per view.
- L3 (2026-12-22): T1 done in src/history/ui/muscleMap/.
  - bodyPaths.ts holds the male front and back paths of react-native-body-highlighter at commit 446e6c004d131795fb4f7d0c5532446a59f63eca, generated from assets/bodyFront.ts and assets/bodyBack.ts. It keeps each region's slug and its left, right and common paths, in the source's drawing order. Its header has the source URL and the LICENSE text verbatim. The view boxes come from components/SvgMaleWrapper.tsx: "0 0 724 1448" for the front and "724 0 724 1448" for the back. The file is 47,051 bytes, 20,705 gzipped. The source's silhouette border path is not copied.
  - types.ts declares MuscleGroupId, SLUG_GROUP and intensityStep. SLUG_GROUP maps each source slug to a group, or to null for head, hair, neck, hands, knees, ankles and feet. intensityStep turns a level into a step: 0 when the level is absent or not above 0, else its quartile from 1 to 4.
  - MuscleMap draws the front and back as figures captioned by frontLabel and backLabel. Each mapped region is a `<g>` with data-group and data-intensity, colored by a CSS-module class: neutral #3d434e, then reds #6e2b27, #a3322a, #db3f2e and #ff5c45. With onSelect, a group is a button: tabIndex 0, aria-label from labels, aria-pressed, and click, Enter or Space call onSelect. Without onSelect, the svg is aria-hidden. The selected group is drawn again on top as a stroke-only overlay.
  - Evidence: RED was 8 of 9 tests failing against a stub that returned null ("Unable to find an accessible element with the role "figure" and name "Front""). The MIT-notice test passed already, because the data file was generated before the test was written. GREEN: `vp test run src/history/ui/muscleMap` passed 9 of 9. `vp check --fix` and `vp check` passed with no warnings, lint errors or type errors.
  - Not checked in a browser: what the gaps between regions look like without the source's silhouette border, and whether the focus stroke shows on every device.
- L4 (2026-12-22): T2 by gentle-ai-worker, in src/history/domain/muscles/.
  - Contents: MUSCLE_GROUPS (16 ids); `muscleKey`, the name normalizer used for matching, renamed by the parent from normalizeExerciseName, which clashed with routine.ts's storage normalizer; an ES/EN dictionary of 45 ordered entries matched on whole words, plurals and filler words; sessionMuscleLoad (primary 1 per set, secondary 0.5, primary wins, duplicates merged, an unassigned list, contributions per group); toLevels; exercisesOfSession(Pick<RoutineSessionDraft,"exercises">), which skips unnamed exercises.
  - RED: 128 failed / 1 passed. GREEN: 129/129. vp check passes.
  - Known limits: "Press banca" and "Press de banca" stay separate lines in the load, though both map to the same muscles. A bare "press" or "extension" is left unknown on purpose.
- L5 (2026-12-22): T3 by gentle-ai-worker.
  - What: src/history/ui/muscleMap/SessionMuscles.tsx (with its CSS module), rendered by SessionDetail below the exercises table, keyed by the session id. It is a region "Muscles worked" / "Músculos trabajados" holding:
    - the MuscleMap fed with `toLevels(sessionMuscleLoad(exercisesOfSession(session), guessMuscles))`;
    - a legend "Fewer sets", the four reds (a new MuscleScale export of MuscleMap, which shares the map's palette variables), "More sets", and "Secondary muscles count half a set.";
    - on selecting a muscle, a panel region named by the muscle that lists "<exercise> — N sets · Primary|Secondary", or "No exercise of this session worked it.". Selecting it again or Close clears it, and Close returns the focus to the muscle;
    - "No muscles assigned: …" / "Sin músculos asignados: …";
    - a `<details>` "List of muscles worked" with each worked group and its set weight, most worked first.
  - Nothing is rendered when no exercise with sets has a name, nor for timer sessions.
  - MuscleGroupId has one source: ui/muscleMap/types.ts re-exports the domain's type.
  - i18n: 16 group labels as `muscleGroups: Record<MuscleGroupId, string>`, plus the captions Front/Frente and Back/Espalda, and the legend, panel, list and unassigned strings. README's Session detail row has one sentence about the map.
  - Evidence:
    - RED: 7 new SessionDetail tests failed with "Unable to find an accessible element with the role "region" and name "Muscles worked"" (or the Spanish name). The "shows nothing" test passed already, as it should. GREEN: `vp test run src/history/ui/SessionDetail.test.tsx --testTimeout=60000` passed 33 of 33.
    - `vp check --fix && vp check` passed. The full `vp test run --testTimeout=60000` exited 0: 128 files, 1963 tests, no "Unhandled".
    - `npx playwright test e2e/history-edit.spec.ts` passed 5 of 5, with a new test at 320 px. That test sees the map, Chest at step 4 and the legend, taps the chest, sees its panel, closes it, opens the text list, and checks there is no horizontal overflow at each step.
    - Screenshot at 390x844 (not committed): /tmp/muscle-map.png.
  - The e2e test had no RED run: it was written after the implementation.
  - The formatter realigned README's whole feature table, because that column grew.
- L6 (2026-12-22): Merged origin/main (routine groups #47) into this branch at 67d6f39. The README table conflict was resolved by keeping main's Supersets row and this branch's Session detail row.
  - Checks: vp check passes; unit tests 2066/2066 with no unhandled errors; e2e 67/67.
  - Native assess: medium tier, not due (under_budget).
  - Deployed to hosting:pruebas for the user's device check.
  - The pruebas site uses the same Firestore project, and so the same rules, as live.
- L7 (2026-12-22): The user's device check on pruebas: "se ve muy bien". The only unassigned exercise was "Vuelos posteriores en banco a 45°", a rear delt fly on an incline bench; the user linked a TikTok video explaining it. Added "vuelo posterior" to the rear delt entry, which gives deltoids as primary and upper back and trapezius as secondary. Test-first: RED 2 failed / 103 passed; GREEN 132/132 in the muscles domain. vp check passes.
- L8 (2026-12-22): The user asked how to correct muscles. The flow was agreed: the same sheet opens from the map, from the routine editor and from the lists; the correction is stored once by exercise name and applies to all past and future sessions; "Vuelos posteriores" and "Vuelo posterior" are different names. A per-session review list and a "Mis ejercicios" list were added. Wizards and bulk edits were rejected because they add complexity for little value. T4 was split into T4a (PR A) and T4b (PR B), to start after feature-help.
- L9 (2026-12-22): Started on feat/muscle-corrections from main 749d77c. gentle-ai-explore mapped the storage patterns; D8-D11 come from it. Accepted limit: an older cached version of the app that deletes an account does not know this collection and would leave it behind, as with every collection added before.
- L10 (2026-12-22): T4a1 by gentle-ai-worker, test-first. No UI: App only receives the store as the optional `muscleCorrections` prop, for T4a2.
  - Domain `corrections.ts` (lenient `parseStoredMuscleCorrection`, strict `storableMuscleCorrection`); port `MuscleCorrections`; Firestore adapter with the body log's version/answered logic; outbox `sportime.outbox.exerciseMuscles.{uid}` and its `.refused` list, which holds sorted exercise keys; fake adapter.
  - Rules: owner only; exactly primary, secondary and updatedAt; the 16 known ids; at least one muscle; no group repeated in a list (`toSet().size() == size()`) or in both; updatedAt is request.time; id of 1 to 400 characters. The longest Hangul name (40 syllables, key of 120) is accepted.
  - D10: erased before blocked (inbox stays last); held and refused ones discarded; sent before sign-out; other-tab guard and confirming around save and remove; privacy texts, delete warning, account help topic and README. Export unchanged. `fakeLocalAccountData` needed no change: the fake never uses the outbox.
  - RED: domain 24 failed; adapter, outbox and fake 32 failed (first with a cache-exists `has`); rules 15 failed with an open rule; deletion 1; texts 3; e2e 2 failed with the old wiring. GREEN: unit 2274/2274, rules 316/316, emulator e2e 64/64, vp check clean.
  - Mutations, all caught and restored: collection left out of the deletion; `has` as a cache-exists check (3 offline tests); no owner check on writes, and on read/delete; any group id accepted.
  - Not proven by a test: `otherTabs.confirming` around save and remove in main.tsx, as for the other stores, and two real tabs or devices editing corrections, which need the UI. The rules must be deployed before the app that writes corrections.
- L11 (2026-12-22): T4a1 is a53ab2f. Native review review-92fd5bbab02e00b9 (escalated as item 2; lenses risk, resilience, reliability): approved and acknowledged. Non-blocking findings:
  - R4-001: account deletion needs the rules deployed first; recorded in D8.
  - R3-001: a correction held from an earlier page load leaves the queue once the cache holds it, so a refusal that arrives later is never reported. To fix in T4a2, with a delayed-rejection test. The adapter was copied from the body log, so the same gap must be checked there.
  - R3-002: a correction with no `primary` list throws a TypeError instead of INVALID_MUSCLE_CORRECTION. To fix in T4a2.
- L12 (2026-12-22): T4a2 by gentle-ai-worker, test-first.
  - Storage follow-ups (adapter and `corrections.ts` only, to commit apart):
    - R3-001: a version-0 refusal is reported even after the queue dropped the item. It is not reported when this page saved or removed the exercise since (a removal now counts as a version), nor while another tab holds a newer save.
    - R3-002: a missing `primary` list throws INVALID_MUSCLE_CORRECTION.
    - The body log HAS the R3-001 gap: in a scratch test outside the repo, a refusal that arrives after the cache confirmed the day is only logged, while the control case, with no cache answer, is reported. Not changed here.
  - UI:
    - `muscleResolver` (domain) uses the correction for the key if there is one, else the guess. `useExerciseCorrections` is the one App-level subscription. It also keeps the refused changes, so one refused after its session was left is still told, and it reads again when History is opened after a failed read.
    - `MuscleCorrectionDialog` has the list and the sheet, each view a Modal of its own. When a ✎ goes with the correction, at once or on a later repaint, the focus goes to "Revisar músculos de esta sesión".
    - Refusals are told in the session's Muscles worked section: by name for its exercises, and as a count for the rest, whose names are not stored.
    - The shared Modal now counts a radio group as its checked option for Tab. Before, Shift+Tab from the sheet's first muscle left the dialog.
    - Without a corrections store the unassigned exercises stay a line of text; with one they are a list, each with its ✎.
  - RED: adapter 1, domain 1, UI 21 failed. GREEN: unit 2306/2306, e2e 74/74, emulator e2e 65/65, vp check clean. The e2e tests were written after the UI, so they had no RED for the feature.
  - Mutations, all caught and restored: guesses win over corrections (8 tests), resolver missing from the deps (6), empty selection allowed (2), refusal alert removed (5); in the adapter, a removal not counted as a version (1) and another tab's newer save ignored (1).
  - One existing e2e expectation changed: a panel row's text now ends with its ✎.
  - Not proven or open:
    - A write the cache took and the server refuses only after another reload is still not reported, as Firestore then resends it with no page listening.
    - A version-0 refusal that arrives after an account deletion discarded the refused list would write that exercise's key back on the device.
    - The refusal alerts were not seen against real rules, only with failing stores in unit tests. No real phone, screen reader or two-device run.
- L13 (2026-12-22): Judgment Day on 635ee2d (tree 5a23b081), two blind judges, one round, no fix round needed. No BLOCKER or CRITICAL rows: JUDGMENT: APPROVED. Informational rows, fixed anyway as T4a2b because they lose data without telling the user (user rule: green tests are not enough):
  - Editing before the corrections load, or after they failed to load, overwrites a stored one: JD-A-002, JD-B-001 (WARNING, both judges; reproduced by B).
  - After a failed read, one save hides every stored correction and disables the retry: JD-A-001, JD-B-002 (WARNING, both; reproduced by B).
  - A removal made during a stalled start is lost and the old correction comes back: JD-B-003 (WARNING, reproduced), JD-A-005 (SUGGESTION).
  - A late refusal writes an exercise key back after account deletion: JD-A-003, JD-B-005 (SUGGESTION, both; reproduced by B).
  - JD-A-004 (key collisions in other scripts), JD-B-004 (refusals lost on reload), JD-B-006 (the dialog escapes `inert`): SUGGESTION.
  - The sheet now highlights only the chosen roles (635ee2d), reviewed by eye at 390x844.
- L14 (2026-12-22): T4a2b by gentle-ai-worker, test-first. All of D12, with the real adapter, outbox, hook and App over an in-memory Firestore (`src/history/infrastructure/testing/deviceFirestore.ts`) that starts late, answers from its cache and refuses late, which the earlier memory store could not do.
  - (a) `MuscleCorrections.subscribe` also tells who answered: `device` (only what is held here), `cache` or `server`. The hook turns it into loading, cached or confirmed, plus failed. The adapter listens with `includeMetadataChanges` and drops news that change nothing, so there are no extra repaints. The sheet keeps only the touched choices; the rest follow what applies.
  - (b) After an error the hook ignores that subscription. History opened again, "Reintentar" and any change start a new one.
  - (c) A removal is held as `{ key, removed: true }` in the same outbox, with the same versions as a save. Any other shape is read as a correction or dropped. `remove` now settles like `save`: once the account is ready and the server answers.
  - (d) After a discard, or once another tab ended the session, the refused list is not written. A change held later, as after a failed deletion, opens it again. main.tsx discards once more after the account is removed.
  - (e) Every refusal of an exercise's last change is kept in the refused list, whichever visit made it.
  - (f) The dialog's portal is inert while the App is blocked, Escape does not close it, and it gets its focus back if the session does not end.
  - (g) `muscleKey` removes marks only from Latin letters. Every Latin character of the basic plane keeps its old key, checked one by one. The longest key is now 160 characters (40 Greek letters with three marks each); the rules' limit of 400 stays.
  - RED: 16 App-level, 8 storage and 7 name tests failed on the old code, the first one storing the guess over the stored correction. GREEN: unit 2353/2353, rules 317/317, e2e 76/76, emulator e2e 68/68, vp check clean. The Playwright tests were written after the code, so they had no RED.
  - Mutations, all 19 caught and restored: the nine asked for, and ten more (metadata changes off, repeats told, no notice of a change, no new read after a save, a held removal not hiding, another tab's end ignored, the refused list closed for good, only old refusals kept, Escape closing, focus not given back).
  - No shared code changed. Same flaws elsewhere, NOT fixed here:
    - (b) `outbox.ts` still tells its subscribers what it holds after the listener failed, which `useLiveList` takes as an answer: contacts, blocked senders, body log and history.
    - (c) A removal only calls `deleteDoc`: firestoreContactStore.ts:148, firestoreBlockedSenders.ts:136, firestoreBodyLog.ts:297.
    - (d) The body log's refused days can be written after a discard: firestoreBodyLog.ts:204.
    - (f) HelpDialog.tsx:50 is also outside `inert`; it is only text.
  - Not proven or open: a refusal that arrives while no page is open is still never heard (L12); the refusal notices against real rules; the wiring in main.tsx for (d), beyond the deletion and sign-out e2e tests; a real phone or screen reader. The list of the session still says "automático" for a guess while the corrections load or cannot be read; only its sheet says so.
- L15 (2026-12-22): Reviews and verify of T4a2b (first committed as 978675d, then split with the same tree so that each part fits the native reviewer).
  - Native reviews approved and acknowledged: review-162ae33f31a017e0 (storage) and review-eb28f9d25de16a3e (sheet). The first UI commit was assessed as not due. Suggestions taken: focus after a block that swapped the sheet's content, and a test that going back to the guess clears an earlier refusal.
  - gentle-ai-verify: no blockers; 240 orderings through the real adapter; account deletion checked on the emulator with 520 documents and a retry; Latin keys unchanged; 16 of 19 mutations caught (the survivors are a wiring only the emulator e2e can see, a missing key test and a near-equivalent one).
  - Accepted limits, with their reasons:
    - W1: a change the cache took before a reload and that the server refuses after it is not reported (this corrects L14: it can happen with a page open). It needs the server to refuse a valid write, which with the rules deployed was never seen; every offline write in the app works this way.
    - W2, W3: two tabs, one of them stalled at start-up, can reach an old answer for the same muscles, or show a refusal another tab already solved. No single-tab case was found.
    - The last write to arrive wins between devices, as everywhere else in the app.
- L16 (2026-12-22): T4a2c by gentle-ai-worker, test-first. W1-W3 not touched.
  - Focus: after a block that does not end the session, the focus goes back to what had it if it is still in the dialog, else to the control the view shown starts at.
  - The session's list says at its top that the corrections are loading, or that they could not be read, with "Reintentar", and shows no origin label meanwhile. Loading reuses the sheet's text. The failure has its own, as the sheet's speaks of "este ejercicio": "No se pudieron leer tus correcciones, así que esto es solo lo detectado por la app." / "Your corrections could not be read, so this is only what the app detected."
  - README: the sheet's warning is said to come offline, when this device has no correction for the exercise.
  - RED: 5 of the new or extended unit tests failed (2 focus, 2 list, the Spanish texts). GREEN: unit 2360/2360, e2e 76/76, emulator e2e 68/68, vp check clean. The Playwright additions (the list at 320 px, loading and failed) were written after the code, so they had no RED.
  - The tests for a refusal gone after "Usar lo detectado por la app" and for variation selectors passed at once. Each failed under its mutation: a change not forgetting the refusal, and the selectors kept.
  - W4: with the muscle corrections out of `discardPendingWrites` in main.tsx, signOut.spec.ts "signing out sends a held muscle correction first…" fails (the refused list stays on the device), 30 of 31 passing; so no assertion was added. The deletion test does not see it, because main.tsx discards once more after the account is removed. main.tsx was restored, with no diff.
  - Not proven: the focus after a block in a real browser; the unit tests imitate what `inert` does to it.
- L17 (2026-12-22): With the user's OK ("Sí, publicá las reglas"), the Firestore rules of this branch (30 added lines, none changed) were released first, and then this version went to hosting:pruebas. Live hosting was not touched.
- L18 (2026-12-22): The user asked for evidence at phone size. Brave at 390x844 with touch, on hosting:pruebas, signed in by the user on a temporary profile (deleted afterwards), against the real Firestore and the released rules. 14 of 14 checks passed:
  - nothing marked is refused; a correction shows as "tuyo", repaints the map and shows in another session; no sideways overflow; no refusal from the server;
  - with this browser's Firestore copy deleted, the server gives the correction back;
  - one made with no connection survives a reload and reaches the server after reconnecting (checked with the copy deleted again);
  - "Usar lo detectado por la app" removes both, from the server too. The account was left as it was found: no corrections.
  - Not covered: a real phone, English by eye, two devices at once.
  - Found on the user's real history: "Remo hammer con maquina agarre neutro." was guessed as a hammer curl (biceps). Hammer is also a brand of machines and a grip, so it now counts only together with "curl"; "martillo" alone comes after every row. RED 4 failed / 181 passed; GREEN 185/185.
- L19 (2026-12-25): T4b starts, after the fixes of silent losses that went first (#51, #52, #53, all live). Decisions in D13.
