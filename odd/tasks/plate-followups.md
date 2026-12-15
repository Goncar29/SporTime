Objective: close the three deferred follow-ups of the plate calculator (Engram `sportime/backlog`, odd/tasks/plate-calculator.md L9, L11, L12).
Branch: feat/plate-followups, from main at 9114d62. Agent shell: binaries in `node_modules/.bin`; Playwright needs `env "PROGRAMFILES(X86)=C:\Program Files (x86)"` and `--workers=1`; stop leftover previews on :4173 before e2e.

## Specs

- S1. User request (L1): "hagamos los pendientes"
- S2. Pending item (plate-calculator L11): at 1000 kg the per-side list repeats "25 +" 19 times; "could be grouped as \"19 × 25 + 15\"".
- S3. Pending item (plate-calculator L9 R2-003, L12 R2-001/R2-002): "PlateDialog re-implements ConfirmDialog modal mechanics (focus, Escape, backdrop, Tab trap)" and "PlateDialog borrows two other CSS modules".
- S4. Pending item (plate-calculator L12 R2-003): "e2e 320 px test repeats trainPush navigation".
- S5. Verification (standing user rule, data-export L6): "como siempre tendremos en cuenta si es necesario realizar pruebas adversariales, a su vez no confies en los test en verdes, debes de demostrar la evidencia de que funciona correctamente"

Decisions (agent, not user requirements):

- D1. Plate lists group a run of 3 or more equal plates as "N × size" ("19 × 25 + 15", "3 × 20 + 5"); runs of 1 or 2 stay as they are ("25 + 25 + 15"), which reads faster at the bar. Same rule in the visible list and the drawing's accessible label, both languages; the drawing still shows every plate.
- D2. One shared modal shell in src/shared/ui (backdrop, role="dialog", aria-modal, label, initial focus target, focus restore to the opener, Escape, Tab trap over the dialog's focusable controls, close only when the press both began and ended on the backdrop) with its own CSS module; ConfirmDialog, FinishDialog (if it is a modal) and PlateDialog use it. Every existing dialog test stays green unchanged; behavior differences are bugs, except that the press-started-inside rule now protects every dialog.
- D3. The e2e routine navigation lives in one helper used by both the training test and the 320 px test.

## Tasks

- [x] T1 (S2, D1) Grouped plate lists in PlateLoadResult (text + aria-label), unit tests, update the exact 1000 kg expectations. Route: worker, test-first. Commit: 639c34a
- [x] T2 (S3, D2) Shared modal shell + CSS; ConfirmDialog, FinishDialog, PlateDialog on it; differential proof that existing dialog behavior is unchanged. Route: worker, test-first. Commit: 7d37786
- [x] T3 (S4, D3) e2e navigation helper in e2e/plates.spec.ts (or e2e/helpers.ts). Route: with T1's worker. Commit: 639c34a
- [x] T4 (S5) Parent evidence: full unit + e2e suites, ego lite at 320 px for the grouped list and the dialogs (Escape, backdrop, drag-out, focus). Route: parent. Commit: (evidence only, L5)

- [x] T5 (S3, D2) Review follow-ups R2-001, R2-002, R2-003, R3-001 (L7). Route: worker. Commit: de40962

## Log

- L1 (2026-12-14): User: "hagamos los pendientes" (after the plate calculator release, PR #37, main 9114d62; pending list in Engram sportime/backlog).
- L2 (2026-12-14): User paused ("mejor deten aqui, estamos al limite"); both workers cancelled, partial T1/T3 edits left uncommitted. Then "ahora si continua".
- L3 (2026-12-15): T1/T3 finished from the partial edits: plates formatter groups runs of 3+ ("19 × 25 + 15", "4 × 20 + 5 + 2,5 + 2,5 + 3 × 1,25"), aria-label grouped, SVG still draws every plate (1000 kg = 40 rects); e2e openPushTraining shared by trainPush and the 320 px test. Fail-then-pass: old ungrouped formatter -> 8/113 fail; ungrouped label only -> 5/113 fail; restored. Parent: vp check on the touched files clean, plates + training tests 98/98; worker: e2e plates 4/4. Stray plateFormat.ts.bak removed by the parent.
- L4 (2026-12-15): T2 worker: src/shared/ui/Modal.tsx (+ Modal.module.css, 13 tests) used by ConfirmDialog, FinishDialog (alertdialog) and PlateDialog; PlateDialog no longer imports other modules (field rules copied into PlateDialog.module.css); backdrop closes unless the last pointerdown began inside (a synthetic click without pointerdown still closes, which App.test.tsx:1579 relies on). Mutation: removing the press-inside rule fails exactly that test. Differential check on App, SignedInApp, AuthGate, ProfileScreen, HistoryScreen, RoutinesScreen, RoutineView, TrainingScreen tests: base 410/410 vs change 410/410, identical per-test lists; consumer tests unedited. Parent rerun: vp check clean, vp test 1520/1520. Visual parity pending (T4).
- L5 (2026-12-15): Parent evidence: full fake e2e 47/47; ego lite (e2e build, es-AR, 360 px): 1000 kg shows "Por lado: 19 × 25 + 15" and aria-label "Barra cargada con 1000 kg: 19 × 25 + 15 por lado" with every plate drawn (41 rects = 40 plates + bar); delete-routine ConfirmDialog (alertdialog) focuses Cancelar, fits 16-344 px, Escape closes and focus returns to "Eliminar Push"; PlateDialog focuses the field, a press in the field dragged out keeps it open, a backdrop tap closes it and the set weight stays 61; PlateDialog screenshot identical to the pre-refactor one (plate-calculator L11).
- L6 (2026-12-15): Native review review-990a45717d9545b6 (risk, readability, reliability) approved and closed; findings: R2-001 (WARNING) Modal docs say a press must begin and end on the backdrop but a click with no pointerdown also closes (kept for App.test.tsx synthetic clicks), the reason is not in the code and PlateDialog doc wording is now inaccurate; R2-002 (WARNING) PlateDialog.module.css copies the calculator field rules verbatim (colors in two places); R2-003 ConfirmDialog .danger restates the shared .button geometry; R3-001 no PlateDialog-level test pins the backdrop rule.
- L7 (2026-12-15): User: "Corregir todos (rec.)" -> T5.
- L8 (2026-12-15): T5 worker: Modal/PlateDialog docs state the real backdrop rule (click with no pointerdown closes, for synthetic/assistive clicks); shared src/shared/ui/Field.module.css used by the calculator page and PlateDialog; ConfirmDialog danger button = Modal .button + `button.danger` colors (no cross-file composes: Vite would reorder the rules); PlateDialog.test.tsx 3 tests (fails with the rule broken, then 3/3). Declared CSS per element identical before/after (17 states). Incident: a preview survived job_stop on :4173, so one e2e run and one ego check reused the pre-T5 build; parent killed it and re-ran: full fake e2e 47/47 on a fresh build, ego lite at 360 px identical results and screenshots (danger button, plates dialog field). vp check clean, vp test 1523/1523.
- L9 (2026-12-15): Native review review-58d63adbc5cfedcf (readability, reliability) of T5 approved and closed; suggestions: R2-001 Modal comment names App.test.tsx as the reason; R2-002 PlateDialog.module.css comments stacked out of order; R3-001 a press that began inside and ended with no backdrop click (click inside, or pointercancel) left the flag at "inside", so a later assistive-technology click on the backdrop would not close. User: "Corregir las 3 (rec.)". Fixed ee6f4e3: comment states only the behavioral reason; CSS comments reordered; the backdrop resets the press on every click (capture) and on pointercancel. RED: 2 new Modal tests failed, then GREEN 15/15; vp check clean, vp test 1525/1525, fresh-build e2e 47/47.
