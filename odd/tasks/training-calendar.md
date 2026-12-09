Objective: a month calendar of trained days in History (feature 2 of the roadmap in Engram `sportime/backlog`), built on the client from the sessions already loaded.
Branch: feat/training-calendar, from main at a0647bc. Agent shell: run binaries from `node_modules/.bin` (PATH); Playwright needs `env "PROGRAMFILES(X86)=C:\Program Files (x86)"` and `--workers=1`.
Exploration (gentle-ai-explore, L2) found no range query: only the newest 100 sessions are loaded (`HISTORY_WINDOW`); local-date helpers live in src/history/domain/progress.ts (`weekStart`).

## Specs

- S1. Location (user's answer): "Tercera vista en Historial (Recomendado)" - "Sesiones | Calendario | Progreso: cada vista con un solo tema; Sesiones sigue abriendo por defecto. Reviso que los 3 botones entren a 320 px."
- S2. Each day (user's answer): "Rutina y timer con marcas distintas (Recomendado)" - "Ej.: punto verde = rutina, punto celeste = timer; un día puede tener los dos."
- S3. On tap (user's answer): "Lista debajo las sesiones del día (Recomendado)" - "Nombre de la rutina o modo del timer, hora y duración, sin salir del calendario."
- S4. How far back (user's answer): "Últimas 100 sesiones + aviso (Recomendado)" - "Sin lecturas extra ni cambios en Firestore; avisa \"De tus últimas 100 sesiones\" cuando corta, como el gráfico y los récords."

Decisions (agent, presented to the user and accepted with "me parece perfecto asi"; not user requirements):

- D1. Weeks start on Monday, as the weekly streak; weekday initials and month names come from `Intl.DateTimeFormat(language)`.
- D2. Opens on the current month; ‹ › move by month; › is disabled on the current month (no future).
- D3. Today is outlined; days without sessions are not buttons; each trained day is a button whose accessible name says the date and how many routines and timers (not color alone).
- D4. Days come from local date parts (`new Date(y, m, d)`), never by adding 24 h, so daylight-saving changes and late-night sessions stay on their day.
- D5. The "From your last 100 sessions" note shows when the history is full (100 loaded) and the visible month reaches before the oldest loaded session.
- D6. Nothing in Firestore, its rules or the plan changes (Spark).

## Tasks

- [x] T1 (S2, S4, D1, D4, D5) Domain src/history/domain/calendar.ts: day key, sessions by day (routine/timer), month grid Monday-first, where loaded data starts. Route: inline or worker (context backstop), test-first. Commit: f6b0e3a
- [x] T2 (S1, S2, D1-D3, D5) History "Calendar" view: 3-option switch, TrainingCalendar with month header, ‹ ›, grid, marks, today; i18n es/en. Route: worker, test-first. Commit: 49ae92e
- [x] T3 (S3) Selected day's sessions under the calendar, sharing the session row with the Sessions list. Route: worker, test-first. Commit: 2be31ca
- [ ] T4 (S1-S4) e2e (open Calendar, tap a day, no overflow at 320 px), README, ego lite check at 320/360 px. Route: worker + parent browser check. Commit: -

## Log

- L1 (2026-12-09): User: "antes de escribir algun codigo, la feature 2 consiste en cambiar el plan spark a otro pago?" -> no; "si comienza la exploracion".
- L2 (2026-12-09): Exploration (gentle-ai-explore): HistoryEntry finishedAt epoch ms; HistoryLog has subscribe (newest 100), countFinishedBetween, no range fetch; rules allow owner reads; HistoryScreen views sessions/progress (`.views` 2 columns); at 320 px ~41 px per day cell; gotchas: HistoryScreen.test mutates shared `entries`, `entries` uses Date.UTC while `day()` is local.
- L3 (2026-12-09): Answers: "Tercera vista en Historial (Recomendado)"; "Rutina y timer con marcas distintas (Recomendado)"; "Lista debajo las sesiones del día (Recomendado)"; "Últimas 100 sesiones + aviso (Recomendado)". User: "bien como lo implementarias?" -> plan explained (domain/calendar.ts, TrainingCalendar, 3-view switch, shared session row, tests, ~400-500 lines). User: "me parece perfecto asi no creo que sea necesario pruebas adversariales o si?" -> agent: no separate adversarial pass; date edge cases (month starting Sunday, 28/30/31 days, near midnight, DST, Dec->Jan) go into T1 unit tests.
- L4 (2026-12-09): T1 by a worker, test-first: src/history/domain/calendar.ts (dayKey, sessionsByDay -> {routines, timers}, monthGrid Monday-first with nulls, addMonths, loadedSince(entries, full), monthReachesBefore). RED: 18 tests failing with "not implemented", then GREEN. Covers Feb 2026/2028, Apr, Jan, March 2026 (starts Sunday), June 2026 (starts Monday), Dec<->Jan, 23:50/00:10, routine+timer day, DST days (EU 29 Mar, US 8 Mar 2026). Parent re-ran: src/history/domain 5 files / 63 tests; worker: vp check clean, tsc 0.
- L5 (2026-12-09): T2 by a worker, test-first (49ae92e): HISTORY_VIEWS sessions/calendar/progress; TrainingCalendar (region "Calendar"/"Calendario", h2 month from Intl, ‹ › "Previous month"/"Next month" with › disabled on the current month, table Monday-first with narrow weekday abbr, trained days are buttons named by t.calendarDay e.g. "December 9: 1 routine, 1 timer", marks data-mark routine (--accent) / timer (#5ad1ff), today aria-current="date", D5 note via monthReachesBefore). Switch font clamp(0.875rem, 4.5vw, 1.125rem), 3 minmax(0,1fr) columns. Seam for T3: optional onSelectDay(dayKey). RED: 17 TrainingCalendar + 1 messages + 5 HistoryScreen failing; GREEN. Parent re-ran: src/history src/i18n src/app 18 files / 480 tests, tsc 0. 320 px fit estimated only; T4 measures it. Known: month does not advance if the app stays open across a month boundary.
- L6 (2026-12-09): Native review of T1+T2 (lineage review-90c3f593c91ce992, readability + reliability): approved; 4 non-blocking findings. Fixed in T3 (2be31ca): R3-001 monthReachesBefore uses <= (the oldest loaded day may be partial, also when it is the 1st); R2 addMonths JSDoc; R2 progressWindow kept (ProgressChart/PersonalRecords outside the worker's surfaces) with a JSDoc listing its users. Left: R3-002 (month seeded from now on mount; does not advance if open across a month boundary).
- L7 (2026-12-09): T3 by a worker, test-first (2be31ca): selecting a trained day (aria-pressed, toggles, cleared on month change) lists its sessions newest first under "Sessions on December 9"/"Sesiones del 9 de diciembre"; SessionRow extracted from HistoryScreen (delete × only with onRemove; Sessions list unchanged, its existing tests are the guard). RED 8 (A, B), GREEN. Parent re-ran: src/history src/i18n src/app 18 files / 488 tests, tsc 0. Risk: item 3 candidate (SessionRow is shared with the existing Sessions list) - covered by its unchanged tests; T4 e2e reruns the whole suite.
