Objective: let the signed-in user download their session history as CSV or JSON (feature 3 of the roadmap in Engram `sportime/backlog`).
Branch: feat/data-export, from main at 155242e. Agent shell: run binaries from `node_modules/.bin` (PATH); Playwright needs `env "PROGRAMFILES(X86)=C:\Program Files (x86)"` and `--workers=1`.
Exploration (gentle-ai-explore, L2): sessions live in `users/{uid}/history` (`HistoryEntry`, parsed by `parseHistoryEntry`); `HistoryLog` only loads the newest 100 (`HISTORY_WINDOW`), no full read; no download code exists; Profile menu has Settings/Privacy items.

## Specs

- S1. Format (user's answer): "CSV y JSON, el usuario elige (rec.)"
- S2. Scope (user's answer): "Solo el historial de sesiones (rec.)"
- S3. CSV shape (user's answer): "Una fila por serie (fecha, rutina, ejercicio, serie, reps, peso, unidad) (rec.)"
- S4. How many sessions (user's answer): "Todas, desde el servidor (necesita conexión) (rec.)"
- S5. Placement (user's answer): "Perfil, junto a Privacidad (rec.)"
- S6. Column headers (user's answer): "En el idioma de la app (rec.)"
- S7. Verification (user, L6): "como siempre tendremos en cuenta si es necesario realizar pruebas adversariales, a su vez no confies en los test en verdes, debes de demostrar la evidencia de que funciona correctamente"

Decisions (agent, presented before the form; not user requirements):

- D1. CSV follows the app language for spreadsheets: Spanish uses `;` between columns and a decimal comma (`62,5`); English uses `,` and a decimal point. UTF-8 BOM, CRLF line ends, RFC 4180 quoting (`"` doubled), and user text starting with `=`, `+`, `-`, `@`, tab or CR is prefixed with `'` so spreadsheets never run it as a formula.
- D2. CSV columns, in order: date (local time with offset, `2026-12-09T18:30:00-03:00`), type (routine/timer, translated), name (routine name, or the timer mode's label), exercise, set (1-based), reps, weight, unit, duration in seconds (`activeMs` rounded). A routine session gives one row per set; an exercise without sets gives one row with empty set columns; a set with nothing logged keeps its row with empty reps/weight. A timer session gives one row with empty exercise/set columns. Rows go newest session first.
- D3. JSON: `{ "app": "SporTime", "version": 1, "exportedAt": ISO, "sessions": [...] }`, newest first; each session has `id`, `type` (`routine`|`timer`), `finishedAt` (ISO with offset), `finishedAtMs`, `activeMs`, then `marks` + `config` (timer, `roundNames` as an array; `marks` kept so no user data is dropped, L4) or `routine` + `exercises` (routine). Pretty-printed with 2 spaces.
- D4. File names: `sportime-YYYY-MM-DD.csv` / `.json` (local date of the export).
- D5. A new `HistoryLog.listAll()` reads every session from the server in pages (`orderBy finishedAt desc`, `startAfter`), merges sessions still waiting in the outbox (no duplicate ids), and fails when offline; the fake log implements it too. One Firestore read per session; rules and plan (Spark) do not change.
- D6. The file is saved with a Blob and `<a download>` through an injectable helper (like `copyText`), so tests can fake it.
- D7. Profile gets "Exportar mis datos" next to Privacy; it opens a page (back button, like Settings) with a short explanation and two buttons "Descargar CSV" / "Descargar JSON"; while reading it shows a status and disables the buttons; success says how many sessions were exported; no sessions says so and downloads nothing; failure shows a `role="alert"` message (offline included). i18n es/en.

## Tasks

- [x] T1 (S1-S3, S6, D1-D4) Domain src/history/domain/export.ts: CSV and JSON builders and file name, pure. Route: worker, test-first. Commit: 25c918c
- [x] T2 (S4, D5) `HistoryLog.listAll()` in Firestore + fake logs, outbox merge, offline failure. Route: worker, test-first. Commit: 54d77a5
- [x] T3 (S5, D6, D7) download helper, Export page, Profile item, App wiring, i18n. Route: worker (context backstop), test-first. Commit: 540a351
- [x] T4 (S1-S7) e2e (download CSV/JSON from Profile), README, browser check at 320/360 px. Route: worker + parent browser check. Commit: c7cf957

## Log

- L1 (2026-12-10): User: "en que quedamos?" -> next is feature 3 (export CSV/JSON); "hazlo" (start exploration).
- L2 (2026-12-10): Exploration (gentle-ai-explore): data model `users/{uid}/history` (timer: config/finishedAt/activeMs/marks; routine: routine/exercises with per-set reps/weight/weightUnit kg|lb, stored as tab text); `HISTORY_WINDOW = 100` live query; paging precedent `firestoreAccountData.ts:37` (`getDocsFromServer` + `limit`); no Blob/download/share code; `copyText.ts` injectable pattern; Profile menu items with optional `onOpenX`; i18n keys in `src/i18n/messages/types.ts`, `es.ts`, `en.ts` checked by `messages.test.ts`; e2e fake history seeded via localStorage `sportime.fakeHistory.e2e-user`, clock pinned with `page.clock.setFixedTime`.
- L3 (2026-12-10): User submitted the design form: format both, scope history, CSV per set, all sessions from the server, Profile placement, localized headers, no notes (S1-S6).
- L4 (2026-12-10): T1 worker: 28 tests; added timer `marks` to the JSON (D3 updated), JSON times carry milliseconds, text with `;` or `,` is quoted in both languages. The pre-commit hook (`vp check --fix`, vite.config.ts `staged`) pulled T2's in-progress files into the T1 commit; it was undone with `git reset --soft HEAD~1` and T1 waits for T2 to finish.
- L5 (2026-12-10): T2 worker: pages of 500 via getDocsFromServer + startAfter, outbox read before and after the server read, ids deduplicated; 7 new tests; HistoryScreen.test `logOf` got `listAll` (parent). vp check clean, vp test 1398/1398. T1 committed with --no-verify after a whole-tree `vp check` passed (the hook re-stages the tree). Real-server paging check pending for T4 (emulator).
- L6 (2026-12-10): User: "como lo probaras? con eco lite?" -> plan: unit, e2e fake backend with download capture, emulator e2e >100 sessions + outbox, ego lite 320/360 with CDP download capture and offline; iOS installed-PWA download and opening in Excel/Sheets by the user on sportime-pruebas. Then: "como siempre tendremos en cuenta si es necesario realizar pruebas adversariales, a su vez no confies en los test en verdes, debes de demostrar la evidencia de que funciona correctamente" (S7).
- L7 (2026-12-10): Parent evidence for T1 (scratch script, deleted): hostile names `=HYPERLINK(...)`, `Press; banca, "plano"`, `-Dominadas\nlastradas` came out quoted and guarded (`"'=HYPERLINK(""http://x"";""clic"")"`, `"Press; banca, ""plano"""`, `"'-Dominadas\nlastradas"`); BOM, CRLF, 62,5 kg / 135 lb per set, empty set row kept, unnamed exercise empty, timer row `Timer;TABATA;;;;;;240`, ISO -03:00. T3 worker: 15 new tests, vp test 1414/1414, vp check clean; Spanish copy uses tú like the existing messages. Slice: 1454 authored lines in 3 commits, one work unit each.
- L8 (2026-12-10): T4 worker: e2e/export.spec 4/4 (rerun by parent 4/4), full fake e2e 43/43, emulator history-export 1/1 (1000 seeded + 2 held -> 1002 unique ids), full emulator suite 53/53, vp test 1414/1414.
- L9 (2026-12-10): Parent ego lite check (S7). Fake build, 320 px es-AR, 150 hostile sessions: Profile -> Exportar mis datos, no overflow (scrollWidth 320), CSV and JSON captured with CDP: BOM EF BB BF, 603 records all with 9 columns by an RFC 4180 parse, formulas guarded (=, +, -, @, tab), embedded newline kept quoted, 200-char name, emoji and Ñ intact; JSON 150 sessions, 150 unique ids equal to the seed, newest first, names unchanged; status "Se exportaron 150 sesiones.". Emulator build, 360 px, signed-in empty account: item right after Privacidad; "No hay sesiones para exportar." with no file; offline: "Leyendo tu historial…" with both buttons disabled, then alert "No hay conexión con el servidor. Prueba de nuevo en un rato." after 1.6 s, no file, buttons enabled again; a double tap while reading hit a disabled button. Not shown: one file per double tap with data (empty account), iOS installed-PWA download, opening in Excel/Sheets (user, on sportime-pruebas). Native assess 54d77a5..c7cf957: medium, reviewDue false (under budget).
