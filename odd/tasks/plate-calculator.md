Objective: a plate calculator (feature 4 of the roadmap in Engram `sportime/backlog`): for a target barbell weight, show which plates go on each side.
Branch: feat/plate-calculator, from main at 6f9f231. Agent shell: binaries in `node_modules/.bin`; Playwright needs `env "PROGRAMFILES(X86)=C:\Program Files (x86)"` and `--workers=1`; stop leftover previews on :4173 before e2e.
Exploration (gentle-ai-explore, L2): units are per set ("kg" | "lb", default kg, `WEIGHT_UNITS` in src/routines/domain/routine.ts), weights 0-1000 with one decimal (`parseWeightInput`); set row in src/training/ui/TrainingScreen.tsx:405-466; dialogs ConfirmDialog/FinishDialog; Profile items via optional `onOpenX`; settings persistence pattern `sportime.soundSettings` (port + localStorage store + parse with defaults).

## Specs

- S1. Entry point (user's answer): "Botón junto al peso al entrenar + página en Perfil (rec.)"
- S2. Unit (user's answer): "La de la serie (kg o lb); en Perfil elegís (rec.)"
- S3. Bar (user's answer): "20 kg / 45 lb por defecto, con opciones 15 y 10 kg (rec.)"
- S4. Plates (user's answer): "Juego estándar, y podés marcar cuáles tenés (guardado en el dispositivo) (rec.)"
- S5. Collars (user's answer): "No contarlos (rec.)"
- S6. Unreachable weight (user's answer): "Mostrar el más cercano por debajo y por arriba (rec.)"
- S7. While training (user's answer): "Sí, con un botón \"Usar\" (rec.)"
- S8. Display (user's answer): "Lista por lado + dibujo simple de la barra cargada (rec.)"
- S9. Verification (standing user rule, data-export L6): "como siempre tendremos en cuenta si es necesario realizar pruebas adversariales, a su vez no confies en los test en verdes, debes de demostrar la evidencia de que funciona correctamente"

Decisions (agent, not user requirements):

- D1. Standard plates: kg 25, 20, 15, 10, 5, 2.5, 1.25; lb 45, 35, 25, 10, 5, 2.5. Every marked size is available in unlimited pairs. Bars: kg 20 (default), 15, 10; lb 45 (default), 35, 25 (the lb counterparts of the kg options).
- D2. Solver (pure domain): works in integer hundredths to avoid float error; per side = (target - bar) / 2; exact load uses the fewest plates, heaviest first (dynamic programming, so a subset like {15, 10} still makes 20 per side as 10+10). When not exact, it returns the nearest reachable total below and above (each with its plates); a target below the bar, or above the reachable range, says so. Totals with the standard sets are multiples of 2.5 kg / 5 lb, so they always fit the one-decimal weight rule.
- D3. Settings saved on the device under `sportime.plateSettings` (port + localStorage store + parse with defaults, like `sportime.soundSettings`): bar per unit and the marked plates per unit; at least one plate must stay marked. The key is erased with the other local data on sign-out if that list exists (check src/account/infrastructure/localAccountData).
- D4. Profile page "Calculadora de discos": unit switch (kg/lb), bar choice, plate checkboxes, a target weight field (`parseWeightInput`, decimal comma or point), and the result. While training: a "Discos" button next to the weight field opens a dialog with the set's weight and unit; each result (exact, below, above) has "Usar", which fills that set's weight and unit and closes the dialog.
- D5. Result: list per side ("Por lado: 20 + 10 + 2,5") and a simple SVG bar drawing with plates sized by weight; the drawing has a text alternative; numbers formatted with `Intl.NumberFormat(language)`; i18n es/en (Spanish uses tú like the rest of the app).
- D6. Nothing changes in Firestore, its rules or the stored set format.

## Tasks

- [x] T1 (S2-S6, D1, D2) Domain src/plates/domain: standard sets, bars, solver (exact / nearest below and above / below bar / out of range), settings parse with defaults. Route: worker, test-first. Commit: 43e8b1e
- [x] T2 (S1-S4, S8, D3-D5) Settings store, Profile page "Calculadora de discos" with result list and bar drawing, i18n, App wiring. Route: worker, test-first. Commit: 1194963 (solver perf), 2098d86
- [x] T2b (D2, D5) Review follow-ups R2-001..R2-006, R3-001 (L6). Route: worker. Commit: 487aeac
- [x] T3 (S1, S2, S7, D4) Training: "Discos" button next to the weight, dialog with the set's weight/unit, "Usar" fills the set. Route: worker, test-first. Commit: 2ae9787
- [x] T3b (D4) Review follow-ups R2-001, R2-002, R2-004, R3-001 test (L9); R2-003 (shared modal with ConfirmDialog) deferred as a follow-up. Route: worker. Commit: f24ab0e
- [ ] T4 (S1-S9) e2e (Profile page and training dialog, 320 px), README, ego lite check with evidence. Route: worker + parent browser check. Commit:

## Log

- L1 (2026-12-12): User: "continuamos" -> next roadmap feature is 4 (plate calculator); exploration started.
- L2 (2026-12-12): Exploration (gentle-ai-explore): no plate/bar code; per-set units kg/lb, default kg; weights 0-1000, one decimal, `parseWeightInput` accepts `.` or `,`; set row TrainingScreen.tsx:405-466 with ConfirmDialog/FinishDialog patterns; Profile `onOpenX` items; SettingsScreen page shape; sound settings store pattern (`sportime.soundSettings`, parse with defaults, tests for null/bad JSON); numbers via Intl.NumberFormat(language, maxFractionDigits 1).
- L3 (2026-12-12): User submitted the design form with every recommended option and no notes (S1-S8).
- L4 (2026-12-12): T1 worker: src/plates/domain (solvePlates, STANDARD_PLATES, BARS, DEFAULT_BAR, MAX_LOAD, parsePlateSettings, togglePlate keeps at least one plate); 29 tests incl. adversarial sweep. Parent evidence (scratch script, deleted): 100->25+15; 60 with {15,10}->10+10; 61->below 60 [20], above 62,5 [20,1.25]; 15->belowBar; 135 lb->45; 1001->below 1000 only; 57,5 with {20}->below 20, above 60; -5 invalid. Perf: ~7-8.5 ms per solve on desktop for any target (the table always reaches 1000); to bound it to the target in T2. vp check clean, vp test 1457/1457.
- L5 (2026-12-14): T2 worker: solver table bounded to target side + largest plate (100 kg 7.3 -> 0.9 ms, 999 kg 14.5 -> 7 ms, results unchanged); PlateSettingsStore `sportime.plateSettings` (kept on sign-out like soundSettings: localAccountData has no erase list, so the D3 erase clause does not apply); PlateLoadResult({result, unit, onUse?}) with list + SVG role=img; PlateCalculatorScreen in Profile after Exportar mis datos; store wired via optional `TimerDependencies.plateStore` (SignedInApp was outside the surfaces). Parent rerun: vp check clean, vp test 1484/1484. Browser check at 320 px pending (T4).
- L6 (2026-12-14): Native review review-7bc1ce6195482f60 (readability, reliability) of T1+T2 approved and closed; findings: R2-001 unused `number` formatter in plateFormat.ts; R2-002 parsePlateSettings pairs kg/lb with WEIGHT_UNITS[0]/[1] by order; R2-003 DEFAULT_BAR duplicates BARS[unit][0]; R2-004 `sideTwice` unclear; R2-005 unnamed drawing constants (0.85, 24, 72) must fit HEIGHT; R2-006 message key `useLoad` looks like a hook; R3-001 initial-state test does not assert the invalid-weight message and aria-invalid are absent before typing. User: "Corregir todos junto con T3" -> T2b.
- L7 (2026-12-14): T2b worker fixed R2-001..R2-006 (no behavior change) and added the R3-001 first-render checks; no real bug (parseWeightInput("") is undefined, the screen flags only null). Parent proved the R3-001 test can fail: with the screen flagging `== null` it fails (1 failed / 11), then restored. vp check clean, vp test 1485/1485.
- L8 (2026-12-14): T3 worker: TrainingScreen gets optional `plateStore`; one "Discos" button for the set being typed (name "Discos para la serie N de <ejercicio>"); PlateDialog (role=dialog, focus on target, Tab trapped, Escape/outside/Cancel restore focus, read-only bar/plates with "Barra: 20 kg. Puedes cambiarla, y tus discos, en Perfil."); Usar fills the weight with the screen format (62,5) and keeps the unit. RED 9 failed/35 then GREEN 35/35; App wiring test proven to fail without the prop. Parent rerun: vp check clean, vp test 1497/1497. 320 px browser check pending (T4).
- L9 (2026-12-14): Native review review-750a761cdb2cd28b (readability, reliability) of T2b+T3 approved and closed; findings: R2-001 `loadingPlates` reads like an async flag; R2-002 PlateDialog relies on parseWeightInput number/undefined/null contract without a comment; R2-003 PlateDialog re-implements ConfirmDialog modal mechanics (focus, Escape, backdrop, Tab trap); R2-004 drawing test hardcodes 20/45 bars; R3-001 WARNING Use with 1000 could write "1,000" if the formatter groups. Parent check: TrainingScreen.tsx:137 uses useGrouping: false, so R3-001 is not a bug; a 1000 test is still added. User: "Los chicos ahora; R2-003 anotado (rec.)" -> T3b; R2-003 is a follow-up.
- L10 (2026-12-14): T3b worker: platesOpen rename, parseWeightInput contract comment, DEFAULT_BAR in the drawing test, 1000 kg Use test (fails with useGrouping: true -> "1,000", passes restored). Parent: vp check on the 4 files clean, vp test src/training src/plates 104/104.
