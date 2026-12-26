# Suggest the next weight

Objective: when the last session reached the top of the rep range, training suggests going up in weight, by a step the user can change for each exercise.
Branch: feat/next-weight, from main at a9ed46d (the version in production). Roadmap, "Next", item 1.

## Specs

- S1. Roadmap, agreed with the user: "**Suggest the next weight**: when the top of the rep range was reached, propose raising the weight. Training already prefills the last session's sets."
- S2. When (user's choice): "All sets at the top of the range (recommended)". Of the warm-up sets, which the app cannot tell apart: "Only those at the heaviest weight (recommended)": "Lighter warm-up sets don't block the suggestion".
- S3. How much (user's choice): "2.5 kg, editable per exercise (recommended)": "A squat and a lateral raise don't go up by the same amount".
- S4. How it shows (user's choice): "Notice with a button to apply it (recommended)": "Your weight only changes if you tap it".
- S5. Where the step is saved (user's choice): "In your account (recommended)": "Same on every device, in every routine. Needs new Firestore rules, published before the app, and more work".
- S6. Reps on apply (user's choice): "Back to the bottom of the range (recommended)": "For 8-10, goes from 10 to 8, as usual with more weight".
- S7. User, standing rule: "cuando veas que los test salen en verdes no confies, hay que tener evidencia de que todo salga correctamente".

## Decisions (agent-owned)

- D1. The rule. "Last time" is what training already shows: `lastSets`, from any routine. Of its sets, those at the heaviest weight count, compared across kg and lb; all of them must have reps, and at least as many as the top of the range in the training now open. A single value (8) is its own top. Without reps in the routine, or without a weight above 0, nothing is suggested. In a superset or circuit, the sets at the heaviest weight must also be at least its rounds: fewer means it was cut short. Elsewhere nobody knows how many sets were planned, so one set can be enough; accepted.
- D2. The range is today's: a stored session keeps no range, and storing one would change its format and rules. The help says so.
- D3. The suggestion is the heaviest weight plus the step, in the unit of last time, with at most one decimal and at most 1000; past that, nothing.
- D4. The step: 2.5 kg, or 5 lb for a weight in lb. The user's own is one number with its unit, above 0 and at most 100, with at most one decimal. One saved in the other unit is not converted: the default applies, and the sheet to edit it says which one is in use.
- D5. When: before the first set of that exercise in this training, and only once the history is known. It hides while the weight typed already reaches the suggestion. It shows again after leaving the exercise or reloading, as applying it stores nothing.
- D6. Applying fills the weight, its unit and the bottom of the range, all still editable, and logs nothing. A set filled only by the button does not count as "typed and not logged" when finishing. The focus goes to a sensible place, and the change is announced.
- D7. Storage: `users/{uid}/weightSteps/{muscleKey}`, fields exactly `step`, `unit` and `updatedAt` (the server's time). `muscleKey`, as exerciseKey can contain "/" and depends on the device's language. An exercise with an empty key uses the default and cannot be edited. Going back to the default deletes the document. Reading is lenient: a value out of bounds counts as none.
- D8. It follows the muscle corrections in everything that prevents silent losses (muscle-map.md D8, D10 and D12): held on the device until Firestore has it, a durable removal, refusals kept until dismissed, nothing written after the account's data is discarded. The mechanism is shared with them, not copied, and the corrections do not change behavior. Until the steps are read, the notice uses the default only if it says so; one that cannot be read never blocks training.
- D9. Everything that erases or lists user data learns the new collection: account deletion, outbox discard, the check before sign-out, other tabs, the fake adapters, the privacy texts, the delete warning and the help. The export stays as it is.
- D10. HARD deploy order: the rules go out before any build that uses them, on pruebas too, as it shares the live project; account deletion reads the collection. Publishing them needs the user's OK.
- D11. The step is edited from the notice, and from each row of "Mis ejercicios" with the same sheet. Not in the routine: the format would change and an older version would drop the exercise.
- D12. Not included: matching the user's plates (the Plates button is there), warm-up marks, lowering the weight after a bad day.

## Tasks

- [x] T1 (S3, S5, D4, D7-D10) Storage: domain, port, Firestore/outbox/fake adapters over the mechanism of the muscle corrections, rules with their tests, wiring, account deletion, sign-out, privacy and deletion texts, emulator e2e. Route: worker, test-first; risk 1 and 2, own commit. Commit: 75c78f2 (shared storage), and the one that holds L3
- [x] T2 (S1-S4, S6, D1-D6) The rule in the domain, and the notice in training with the default step or the user's. Route: worker, test-first. Commit: the one that holds L4
- [x] T3 (S3, D4, D8, D11) The sheet to edit the step, from the notice and from Mis ejercicios; refusals; help topic, What's new, README, e2e. Route: worker, test-first. Commit: the one that holds L6
- [x] T4 Independent verify, native review, the user's OK for the rules, pruebas, evidence at phone size, PR. Route: parent. Evidence: L4-L9

## Log

- L1 (2026-12-25): The user agreed to the feature in the roadmap of 2026-12-22 and, after #55, answered the questions quoted in S2-S6.
- L2 (2026-12-25): Map of the code (gentle-ai-explore), what weighed most: a 7th field on a routine's exercise makes older versions drop the exercise; sessions keep neither the range nor planned sets; applying through `change()` marks the set as typed (TrainingScreen.tsx:233-237); prefilled reps are last time's last set, so raising only the weight would leave the top reps one tap from being logged.
- L3 (2026-12-25): T1 by gentle-ai-worker, test-first; reviewed by the parent.
  - The muscle corrections' adapter, outbox, fake and hook are now generic (`*ExerciseSettings*`), with the corrections as thin wrappers; none of their tests changed, and that step alone passes 491 tests.
  - RED: domain 33, adapters, hook, App, account and texts 33, rules 7 without the rule and 26 with an owner-only one. 16 of 17 mutations caught; the other is a line of the shared adapter that no test covered before either.
  - Checks: vp check clean; unit 3190/3190; rules 349/349; emulator account, signOut and muscle-corrections 38/38. With the old rules account deletion fails, which confirms D10.
  - For T2 and T3: `useWeightSteps` is called in App.tsx, its result still unused; `weightStepFor(name, unit, list)` and `isStepAmount`. Saving 2.5 kg stores a document; only `restoreDefault` deletes it.
- L4 (2026-12-25): T2 by gentle-ai-worker, test-first; reviewed by the parent. Native review of T1 alone, in two review-only commits with exactly its production code and rules: both approved, no finding to fix.
  - The rule is `nextWeight` in src/history/domain/nextWeight.ts; kg and lb compare as the records do. "Before the first set" is of that place in the routine, so a warm-up in a row of its own does not block the working one.
  - RED: 30 domain, 26 of 27 screen, 2 App tests. 30 of 31 mutations caught. Checks: vp check clean; unit 3274/3274; e2e 91/91. No existing test changed.
  - The button comes before the step, so a double tap never lands on "Serie hecha". With the notice that button ends at 636 px of a 640 px screen in the usual case: T3 has no height to spare there.
- L5 (2026-12-26): Independent verify of T1 at acdf90d: no blockers. The corrections gave identical traces to production over 2,800 random sequences and 600 with versions mixed, and the hook over 700; 4,000 sequences of steps lost nothing; 3,379 amounts, no disagreement between the rules and the domain. With the old rules, deleting an account fails midway even without steps (D10).
  - A line of the shared adapter that protects a step saved after a removal whose cache read failed had no test: added. Rules mutations, by the parent: 13 of 15 caught; the other two change nothing, as an empty id cannot exist and the other conditions refuse what is not a number.
  - Accepted, low, as production does with the corrections: a refusal that comes while signing out is wiped with the rest; one listener for everybody.
  - The user approved publishing the rules ("Sí, publicalas"); released from that verified copy, with no line of the previous rules changed.
- L6 (2026-12-26): T3 by gentle-ai-worker, test-first; reviewed by the parent.
  - One sheet from the notice and from Mis ejercicios. Its shell, unread states and refusal notices were extracted from the muscles sheet, which matches the previous one in DOM and pixels over 48 states.
  - Found on the way: Save sits over "Serie hecha", so a double tap logged a set. Taps are ignored for 400 ms after the sheet opens and closes.
  - RED: 97 without the sheet and rows, 17 without help and news. Mutations: 20 of 20 after fixing a weak test. Checks: vp check clean; unit 3376/3376; e2e 98/98; emulator next-weight, my-exercises and muscle-corrections 6/6.
- L7 (2026-12-26): Independent verify of T2 and T3 at 7ebe6d4: fit for release. An oracle written from the specs before reading the code agreed in 400,000 cases; 320 sessions through the App showed the notice right in 5,480 states and stored exactly what the fields showed; 380 sessions gave the same screens and storage as production but for the notice; 33 of 40 mutations caught by the unit tests, five more are covered by e2e, and the last two have tests now.
  - Accepted, low: Enter twice on the step's button saves the default as the user's own (the muscles sheet does the same); after closing the sheet in Mis ejercicios nothing shields a double tap, which cannot log a set there; the count of exercises waits for the steps; a change held offline, reloaded and then refused is not told, as production does with the corrections.
  - Emulator e2e 101/101 and rules 349/349 on 7ebe6d4.
- L8 (2026-12-26): On ca7fe67: unit 3379/3379, e2e 98/98. Native review of T2 and T3, in two review-only commits with exactly their production code: both approved. One advisory was a real flaw, fixed with a failing test first: from Mis ejercicios, an amount typed in kg turned into lb if a step in lb arrived from another device before saving. The others ask for tests, left out of the review because of its size.
- L9 (2026-12-26): On hosting:pruebas at 284527d (index-SaWF1QOj.js, 111 files identical to the build), Brave at 390x844 on a temporary profile the user signed in, deleted afterwards, against the real Firestore and its new rules: 9 of 9, after a first run stopped by the script's own locator. A first training suggests nothing; after a warm-up and two sets of 10 at 60 kg the next one suggests 8 × 62.5 kg and changes nothing by itself; the step set to 5 kg there gives 65 kg at once, also with a double tap on Save, and logs nothing; applied and logged; short of the top, the next one suggests nothing; the step seen in Mis ejercicios after a reload, back to the default, and one changed offline kept over closing the app. The user's 19 exercises, 4 routines and 9 sessions were the same before and after. Not proven: a phone, Safari.
- L10 (2026-12-26): The user merged #56 (473a550) after green CI. hosting:live serves index-B4c5-OIK.js, its 111 files identical to the build of main, and loads at 390x844 without errors.
  - Correction to L9: comparing the bundles showed that pruebas had been built from ca7fe67, without the kg/lb fix of 284527d, as the parent ran the fix and the deploy at the same time. The 9 checks did not include that line; it has its own test, and CI ran every suite with it. Pruebas serves the same files as live now.
