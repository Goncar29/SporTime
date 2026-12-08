Objective: personal records per exercise (heaviest weight, best estimated 1RM, most reps), shown as the record to beat while training, celebrated when a set beats one, and listed in History. Feature 1 of the roadmap in Engram `sportime/backlog`.
Branch: feat/personal-records, from main at 3367fad. Agent shell: run binaries from `node_modules/.bin` (PATH), Playwright with `PROGRAMFILES(X86)` set and `--workers=1`.
Exploration found "last time" already exists (TrainingScreen `lastTime`, `lastSets` in src/history/domain/progress.ts), so this feature adds records only.

## Specs

- S1. Scope (user's answer): "Últimas 100 sesiones (recomendado)" - "Se calcula en el dispositivo con lo que ya se carga; sin tocar Firestore ni sus reglas. Igual que el gráfico, avisa 'De tus últimas 100 sesiones' cuando aplica."
- S2. Records detected (user selected all three):
  - "Mayor peso" - "El peso más alto levantado en una serie de ese ejercicio."
  - "Mejor 1RM estimado" - "Máximo teórico para 1 repetición a partir de peso × reps (fórmula de Epley); premia 10×60 aunque no subas el peso."
  - "Más repeticiones" - "Para ejercicios sin peso (dominadas, flexiones): la serie con más reps."
- S3. Hint while training (user's answer): "Mostrar el récord a batir" - "Ej.: 'Récord: 65 kg · 1RM est. 80 kg'. Informa sin recetar cuánto subir."
- S4. Proposal the user accepted ("me gustan todas", order "Sí, ese orden"): "Récords personales: detecta y celebra cuando superás tu marca al terminar una serie (mayor peso, más reps, 1RM estimado) y una lista de récords en Historial."

Decisions (agent, from exploration; not user requirements):

- D1. Exercises are matched by `exerciseKey` (case and extra spaces ignored); unnamed exercises have no records.
- D2. Weights in kg and lb are compared after converting; a record is shown in the unit of the set that holds it. Epley: weight × (1 + reps / 30), only for sets with reps and a weight above 0.
- D3. "Más repeticiones" counts only sets with reps and no weight (or weight 0).
- D4. A set is a new record only when it strictly beats a value that already existed (from history or earlier sets of this training); the first time an exercise is done celebrates nothing.

## Tasks

- [x] T1 (S1, S2, D1-D4) Domain: records per exercise from history entries, and which records a set beats. Route: inline, test-first. Commit: a6fda50
- [x] T2 (S2, S3, S4) Training screen: "record to beat" line and a celebration (visible and announced) when a set done beats a record; i18n es/en. Route: worker (context backstop), test-first. Commit: a99c532
- [x] T3 (S1, S4) History: records list, with "From your last 100 sessions" when the list is cut off; i18n es/en. Route: worker (context backstop), test-first. Commit: 32c1612
- [x] T4 (S1-S4) README and end-to-end check (train → record celebrated → listed in History). Route: worker (context backstop). Commit: ed72cdb

## Log

- L1 (2026-12-08): "se te ocurre algo nuevo como para inegrar al proyecto, para una nueva feature?" -> proposals; "me gustan todas"; order "Sí, ese orden"; reminders "Descartarla".
- L2 (2026-12-08): Answers for feature 1: scope "Últimas 100 sesiones (recomendado)"; records "Mayor peso, Mejor 1RM estimado, Más repeticiones"; hint "Mostrar el récord a batir".
- L3 (2026-12-08): Exploration (gentle-ai-explore): history on the client is the newest 100 sessions (`HISTORY_WINDOW`); history documents cannot be updated (rules `isUnchanged`), so records are computed on the client; sets may mix kg/lb and may lack reps or weight; detection point is `handleSetDone` in TrainingScreen.tsx.
- L4 (2026-12-08): T1 done: src/history/domain/records.ts (`estimatedOneRepMax`, `recordsOf`, `beatenRecords`, `historySets`, `exerciseRecords`, `allRecords`), 13 tests; RED observed (module missing), then 44/44 in src/history/domain. Commit a6fda50.
- L5 (2026-12-08): T2 by a worker: record-to-beat line ("Record: 65 kg · est. 1RM 76 kg" / "Récord: … · 1RM est. …", "Record: 15 reps") and a separate role=status celebration ("New record! Heaviest: 70 kg · Estimated 1RM: 81.7 kg" / "¡Récord nuevo! Mayor peso: …"), counting same-name sets done in this training; cleared on the next set without a record and on moving exercise. Parent added: undoing the set clears the celebration (RED observed). RED observed by the worker (10 UI + 1 i18n failing). Checks: src/training src/i18n src/history 16 files / 182 tests, vp check clean, tsc 0. 320px layout not checked in a browser.
- L6 (2026-12-08): Slice boundary: a6fda50 + a99c532 = 616 authored lines, past the ~400 guide; T3 and T4 go in later commits; delivery shape (one PR or split) chosen when publishing.
- L7 (2026-12-08): T3 by a worker: src/history/ui/PersonalRecords.tsx below ProgressChart, h2 "Personal records"/"Récords personales", ul of exercises (newest first) with "Heaviest: 140 lb · Estimated 1RM: 83.3 kg" / "Most reps: 15" (reuses T2 recordKinds/beatenRecord), hidden without records, `progressWindow` note with the same cut-off as the chart. RED observed (4 failing). Two existing HistoryScreen assertions scoped to their section. Checks (parent): src/history src/i18n src/training 16 files / 187 tests, vp check clean, tsc 0. Known follow-up for T4: e2e/progress.spec.ts:76 getByText("From your last 100 sessions") now matches twice.
- L8 (2026-12-08): T4 by a worker: new e2e in e2e/training.spec.ts (first training no record line/celebration; second shows "Record: 60 kg · est. 1RM 80 kg", 10 × 70 kg celebrates "New record! Heaviest: 70 kg · Estimated 1RM: 93.3 kg", History lists it); e2e/progress.spec.ts note scoped to Progress plus a Personal records check; README Training/History rows. RED by mutating the expected text (1 failed). Worker: full e2e 33/33 with --workers=1. Parent: training+progress e2e 5/5, vp check clean.
- L9 (2026-12-08): Full unit suite: run 1 had 3 failures in App.test (2 real: tests assumed a single role=status and a single listitem; fixed by scoping in a11b4be; 1 QR test passed alone). Run 2: 1305/1306, the only failure SignedInApp.test "shows each account only its own saved workouts" passes 3/3 alone; different tests fail per full run here, so treated as load flakiness, CI is the arbiter. Native assess (origin/main..HEAD, 919 lines): medium, review not due. Feature complete pending push/PR/test site/merge by the user.
- L10 (2026-12-08): "revisa el test fallido y prueba en el navegador ego lite". Flaky test: SignedInApp "own saved workouts" is synchronous (no waits); ~1.0 s alone (0.8 s on main), so a full-suite run under load can hit the 5 s test timeout; third full run 97 files / 1306 tests all passed. Browser (ego lite, fake build on :4180, viewport emulated 320x640 via CDP): first training shows no record line or celebration; History lists records; second training shows "Record: 60 kg · est. 1RM 80 kg", 10×70 celebrates "Heaviest: 70 kg · Estimated 1RM: 93.3 kg", moving exercise clears it, a tie celebrates nothing, 12 pull-ups "Most reps: 12", undo clears it; Spanish History/training render at 320 px. Found a PRE-EXISTING bug outside this feature: while resting, in Spanish, the rest bar ("Saltar descanso") widens the page to 323 px (button clipped); the branch does not touch the rest bar.
- L11 (2026-12-08): Adversarial pass (user: "revisa si es necesario pruebas adversariales"): two real cases fixed test-first in 86c96b0: (1) while the history is loading, no record line and no celebration (a set was compared only with this training's sets); (2) weights within 0.025 kg are the same weight (132.3 lb vs 60 kg is a tie; 0.1 lb or more still beats). RED observed for both. src/history src/training src/i18n src/app: 19 files / 473 tests, vp check clean. The rest bar overflow went to its own branch fix/rest-bar-overflow (551d009).
- L12 (2026-12-08): fix/rest-bar-overflow merged as PR #33 (main 40b9db9) and deployed live. feat/personal-records (not yet pushed) rebased onto it; one conflict in TrainingScreen.module.css (rest-bar media query vs .newRecord), both kept; e2e/training.spec.ts merged cleanly with both new tests.
