Objective: train from a routine (sets, auto rest, logged reps/weight), session history with progress and weekly streak, exercise-name autocomplete, duplicate routines; then copy buttons under the QR codes, lazy-loaded QR screens and an accessibility review.
Branch: feat/routine-training from main at 5534c9f (T1-T6); later slices on their own branches (T7-T8 feat/qr-copy, T9 chore/a11y-review). Test runner: `vp test run`, `vp check`, `vp run test:rules`, `vp run test:e2e`; CI also runs the emulator suite.

## Specs

- S1. Idea 1: "**Entrenar siguiendo una rutina:** abrís una rutina y la app te lleva ejercicio por ejercicio. Arranca sola el descanso que tenga cargado ese ejercicio (por ejemplo 90'') y te deja anotar las repeticiones y el peso que hiciste."
- S2. Sets: "Se agregan en el momento (Recomendado)" - "Cada ejercicio arranca con una serie; tocás 'Serie hecha', anotás reps y peso, arranca el descanso, y podés sumar otra serie o pasar al siguiente. No cambia el formato de las rutinas."
- S3. Rest: "Automático al marcar la serie (Recomendado)" - "Usa el descanso cargado en el ejercicio, con el mismo sonido y vibración del temporizador; se puede saltar."
- S4. Idea 2: "**Historial y progreso:** guardar cada sesión terminada y mostrar el peso de la vez anterior en cada ejercicio, un gráfico de cómo evoluciona y la racha semanal."
- S5. Streak: "Semanas seguidas entrenando (Recomendado)" - "Cuenta semanas consecutivas con al menos un entrenamiento; perdona días de descanso."
- S6. What counts: "Rutinas y temporizador (Recomendado)" - "Las sesiones de rutina aparecen en la pestaña Historial junto a las del temporizador; ambas suman a la racha. El progreso de peso sale solo de las rutinas."
- S7. Idea 3: "**Autocompletar ejercicios:** al escribir el nombre de un ejercicio, sugerir los que ya usaste, así no terminás con \"Press banca\" y \"press de banca\" como si fueran distintos."
- S8. Idea 4: "**Duplicar una rutina o usarla de plantilla:** sirve para armar variantes (Día A, Día B, deload) sin cargar todo de nuevo."
- S9. Copy buttons: "en el codigo QR debajo de cualquiera de los dos QR esta el link de la web y por otro lado el email del usuario, hagamos que esos dos sea como una especie de boton que se pueda copiar de mancera sencilla asi si un usuario quiere compartirlo por redes es mas sencillo"
- S10. Idea 7: "**Cargar las pantallas de QR solo cuando se abren:** son unos 11 KiB comprimidos."
- S11. Idea 8: "**Revisar accesibilidad y Lighthouse en el celular:** tamaños táctiles, contraste y lectores de pantalla. Lo que encontremos se arregla en tandas chicas."

## Tasks

- [ ] T1 (S1, S2, S4, S6) Routine session model: sets per exercise (reps, weight, unit), validation, stored form in the existing `users/{uid}/history` (L4), rules + rules tests; History tab lists routine sessions (pulled forward from T3 to keep the union type compiling). Route: inline. Risk: items 1, 2 (new stored format and rules).
- [ ] T2 (S1, S2, S3) Training screen: "Train" from RoutineView, step exercise by exercise, "Set done" logs reps/weight, rest auto-starts with timer cues and can be skipped, add set / next exercise, finish saves the session. Route: inline.
- [ ] T3 (S4, S6) Training shows last weight per exercise (from the history already loaded). Route: inline.
- [ ] T4 (S4, S5, S6) Progress: per-exercise weight chart (routines only) and weekly streak (routines + timer). Route: inline.
- [ ] T5 (S7) Exercise-name suggestions from names already used. Route: inline.
- [ ] T6 (S8) Duplicate a routine. Route: inline.
- [ ] T7 (S9) Copy buttons for the address and email under the QR codes. Route: inline.
- [ ] T8 (S10) Lazy-load the QR screens. Route: inline.
- [ ] T9 (S11) Accessibility and Lighthouse review, fixes in small slices. Route: inline.

## Log

- L1 (2026-12-03): "hagamos desde el punto 1 al 4, sobre el punto5 de compartir lo que haria y quedaria mas seguro es que en el codigo QR debajo de cualquiera de los dos QR esta el link de la web y por otro lado el email del usuario, hagamos que esos dos sea como una especie de boton que se pueda copiar de mancera sencilla asi si un usuario quiere compartirlo por redes es mas sencillo, despues el 7 y 8"
- L2 (2026-12-03): Answers: sets "Se agregan en el momento (Recomendado)"; rest "Automático al marcar la serie (Recomendado)"; streak "Semanas seguidas entrenando (Recomendado)"; counts "Rutinas y temporizador (Recomendado)".
- L3 (2026-12-03): Exploration: routines store exercises as tab-separated lines per stage (`src/routines/domain/routine.ts`), rules near the 1000-expression budget (`firestore/firestore.rules`), timer history `users/{uid}/history` with `{config, finishedAt, activeMs, marks}` and limit 100; navigation is a `Screen` state machine in `src/app/App.tsx`; no clipboard helper, no React.lazy; Spark reads (50k/day) are the first limit, so last-weight and charts must keep reads bounded.
- L4 (2026-12-03): Decision: routine sessions live in `users/{uid}/history` beside timer sessions, told apart by a `routine` field, so the History tab, streak, last weight and chart come from the one query of 100 entries already made (no extra reads). Stored `{routine, exercises, finishedAt, activeMs}`; `exercises` is one string, an exercise per line `name\tsets`, sets space-separated: `10x60kg`, `12`, `x20lb` or `-` (nothing logged). Limits 150 exercises, 20 sets each. Older app versions skip these entries (`parseHistoryEntry` returns null for an unknown shape). `src/history/domain/routineSession.ts`, `historyEntry.ts` (`HistoryDraft = TimerSessionDraft | RoutineSessionDraft`, `isRoutineSession`), Firestore put stores either form, HistoryScreen shows routine name, time, date and "N exercises · M sets". RED observed for domain and HistoryScreen tests; GREEN: src/history + src/i18n 71 tests, tsc clean.
