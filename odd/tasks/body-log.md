Objective: log body weight and body measurements over time and see their evolution in a chart (feature 5 of the roadmap in Engram `sportime/backlog`).
Branch: feat/body-log, from main at ecb8970. Agent shell: binaries in `node_modules/.bin`; Playwright needs `env "PROGRAMFILES(X86)=C:\Program Files (x86)"` and `--workers=1`; before e2e check `netstat -ano | grep :4173` and stop any leftover preview (it serves stale builds).
Exploration (gentle-ai-explore, L2): hand-written SVG ProgressChart (points by index, min/max labels, role=img summary) can be extracted; persistence pattern = Firestore + outbox (firestoreHistoryLog/firestoreContactStore) + fakeStoredList; rules use hasExactly/intBetween per collection; account deletion list in firestoreAccountData.ts:84-94; export is history-only; no cm/in units, no global unit preference, no date picker.

## Specs

- S1. What (user's answer): "Peso + lista fija: cintura, pecho, cadera, brazo, muslo (rec.)"
- S2. Units (user's answer): "Una preferencia: kg/cm o lb/in, se convierte al mostrar (rec.)"
- S3. Entries per day (user's answer): "Uno por día; volver a cargar ese día lo reemplaza (rec.)"
- S4. Date (user's answer): "Hoy por defecto, se puede elegir una fecha pasada (rec.)"
- S5. Where (user's answer): "Página \"Mi cuerpo\" en Perfil (rec.)"
- S6. Chart (user's answer): "Una línea por medida (elegís cuál), por fecha real, rangos 30 d / 90 d / todo (rec.)"
- S7. Corrections (user's answer): "Editar y borrar (rec.)"
- S8. Storage (user's answer): "En tu cuenta (Firestore), funciona sin conexión y se sincroniza (rec.)"
- S9. Export (user's answer): "Incluirlo en el JSON y un CSV aparte (rec.)"
- S10. Verification (standing user rule, data-export L6): "como siempre tendremos en cuenta si es necesario realizar pruebas adversariales, a su vez no confies en los test en verdes, debes de demostrar la evidencia de que funciona correctamente"

Decisions (agent, not user requirements):

- D1. Stored canonical and exact: weight in whole grams (`weightG`), lengths in whole millimetres (`waistMm`, `chestMm`, `hipsMm`, `armMm`, `thighMm`); input in the preferred units (kg or lb, cm or in, decimal comma or point, one decimal) is converted and rounded once; display converts back with one decimal. Ranges: weight 20-400 kg, lengths 10-300 cm. An entry needs at least one value; empty fields are absent, not zero.
- D2. One document per local day: `users/{uid}/bodyLog/{YYYY-MM-DD}` (id = `dayKey`, local date parts), fields `{date, ...values, updatedAt}`; saving a day that already has an entry replaces it (S3, also how editing works); delete removes the day. No future dates.
- D3. Unit preference on the device (`sportime.bodyUnits`: "metric" | "imperial", default metric), like the sound settings store; a kg/cm | lb/in switch on the page.
- D4. Firestore rules for bodyLog: owner only; create/update validate the exact key set (hasOnly the known fields, at least one value), ints within D1 ranges, `date` string equal to the doc id and shaped YYYY-MM-DD, `updatedAt` a timestamp; delete allowed. Rules tests for each rule (emulator). `bodyLog` is added to the account-deletion list (firestoreAccountData) and its test; the privacy text mentions body data.
- D5. Chart: extract the SVG drawing of ProgressChart into a reusable LineChart (points `{value, time}`, x by real time) without changing ProgressChart's output or tests; "Mi cuerpo" shows a measure selector, ranges 30 d / 90 d / todo, one-point and empty states, and a text alternative.
- D6. Page "Mi cuerpo" / "My body" in Profile (onOpenX pattern): form with a date field (`type="date"`, today by default, max today) and the six values in the preferred units; save; list of entries newest first with edit (loads the day into the form) and delete (shared Modal/ConfirmDialog); chart above. Works offline through the outbox like History.
- D7. Export: the JSON gets `body: [...]` (canonical values plus kg/cm numbers) and version 2; a separate body CSV (`sportime-cuerpo-YYYY-MM-DD.csv` / `sportime-body-…`) with the same CSV rules as history (comma, quoted decimals in Spanish, BOM, CRLF, localized headers, values in the preferred units with a unit column); a third button on the Export page.

## Tasks

- [x] T1 (S1-S4, S6, D1-D3, D5) Domain: entry type, unit conversion, input parsing/validation, day id, range filter, chart points; BodyLog port and a fake (fakeStoredList). Route: worker, test-first. Commit: 7688cc4
- [x] T2 (S8, D2, D4) Firestore BodyLog with outbox, rules + rules tests, account deletion, unit preference store, wiring. Route: worker, test-first; risk item 2 (rules) -> own commit. Commit: 46f226a (rules + account deletion), d243b3b (store + wiring)
- [x] T2b (S8, D2, D4) Review follow-ups (L6): always send held days (no stale-cache skip), unit test for the `unavailable` branch, save rejects an entry with no valid value, rules accept only months 01-12 and days 01-31. Route: worker, test-first. Commit: b3de850
- [ ] T3 (S2, S5-S7, D3, D5, D6) LineChart extraction, "Mi cuerpo" page (form, date, list, edit/delete, chart, unit switch), Profile item, App wiring, i18n, privacy text. Route: worker, test-first. Commit:
- [ ] T4 (S9, D7) Export: JSON body + body CSV + button. Route: worker, test-first. Commit:
- [ ] T5 (S1-S10) e2e (fake backend + emulator), README, ego lite evidence. Route: worker + parent. Commit:

## Log

- L1 (2026-12-15): User: "haremos la 5 ahora" (feature 5: body weight & measurements with chart).
- L2 (2026-12-15): Exploration (gentle-ai-explore): see header; ProgressChart.tsx:18-139, firestoreHistoryLog.ts:67-158, fakeStoredList.ts, firestore.rules :4-19 helpers, :428-433 history block, firestoreAccountData.ts:84-94, export.ts:6-16, ProfileScreen.tsx:14-118, App.tsx:180/715/845, calendar.ts:18-21 dayKey.
- L3 (2026-12-15): User submitted the design form with every recommended option and no notes (S1-S9).
- L4 (2026-12-15): T1 worker: src/body domain (units.ts, bodyEntry.ts, chart.ts), ports (BodyLog: subscribe/save/remove/listAll; BodyUnitsStore), fakeBodyLog (`sportime.fakeBody.<uid>`); 45 tests incl. round-trip sweep. Parent evidence (scratch script, deleted): 80,5 kg -> 80500 g; 177,4 lb -> 80467 g -> "177,4"; 32 in -> 813 mm; 19,9 and 400,1 kg -> range; abc, -5, 1,25 -> invalid; empty -> absent; future and Feb 30 dates rejected; all-empty rejected. vp check clean, vp test 1570/1570. Edge for T3: 100 mm (10 cm minimum) shows as "3,9 in", which converts to 99 mm and fails the range: the edit form must keep the stored value of a field the user did not change. parseStoredBodyEntry does not check date == doc id (T2 does).
- L5 (2026-12-15): T2 worker: firestoreBodyLog (outbox skips a held day only when the cached copy has the same values, queued version wins in subscribe/listAll, setDoc full replace, updatedAt = server time, docs with date != id dropped), localStorageBodyUnitsStore (`sportime.bodyUnits`, kept on sign-out like other device settings), rules block users/{uid}/bodyLog/{day} (owner, hasOnly keys, int ranges, date == id and YYYY-MM-DD, updatedAt == request.time) with 16 rules tests (fail-then-pass: removing date == day, raising the length limit), bodyLog erased with the account, App gets optional `body` and `timer.bodyUnitsStore`; production outbox `sportime.outbox.body.<uid>`. Parent rerun: vp check clean, vp test 1591/1591, rules suite on the emulator 254/254. T5 must add a bodyLog check to e2e-emulator/account.spec.ts.
- L6 (2026-12-15): Native review review-5ce8b76600a12e10 (risk, resilience, reliability) of T1+T2 approved and closed; findings: R4-stale-cache-skip (WARNING: the outbox skips a held day when the possibly stale local cache has the same values, so a re-save can be lost to another device), R3-has-unavailable-untested (WARNING: no unit test for getDocFromCache rejecting with unavailable, the normal first-save case), R3-put-null-entry (save does not reject an entry with no valid value), R3-rules-real-day (rules accept impossible dates like Feb 30). User: "Corregir los 4 (rec.)" -> T2b, in parallel with T3.
- L7 (2026-12-15): T2b worker: held days always sent (has() trusts only versions this page wrote and a cache read confirms); unavailable/other-code cache reads tested (mutation-proven); storableBodyEntry + INVALID_BODY_ENTRY, both saves reject bad entries before writing or queueing; rules date regex months 01-12 / days 01-31 (old regex fails the new test on the emulator). Rules suite 256/256. Parent: vp check on body domain/infrastructure/firestore clean, their tests green (T3 files still in progress).
