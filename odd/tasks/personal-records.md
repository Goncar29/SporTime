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

- [ ] T1 (S1, S2, D1-D4) Domain: records per exercise from history entries, and which records a set beats. Route: inline, test-first. Commit: -
- [ ] T2 (S2, S3, S4) Training screen: "record to beat" line and a celebration (visible and announced) when a set done beats a record; i18n es/en. Route: inline, test-first. Commit: -
- [ ] T3 (S1, S4) History: records list, with "From your last 100 sessions" when the list is cut off; i18n es/en. Route: inline, test-first. Commit: -
- [ ] T4 (S1-S4) README and end-to-end check (train → record celebrated → listed in History). Route: inline. Commit: -

## Log

- L1 (2026-12-08): "se te ocurre algo nuevo como para inegrar al proyecto, para una nueva feature?" -> proposals; "me gustan todas"; order "Sí, ese orden"; reminders "Descartarla".
- L2 (2026-12-08): Answers for feature 1: scope "Últimas 100 sesiones (recomendado)"; records "Mayor peso, Mejor 1RM estimado, Más repeticiones"; hint "Mostrar el récord a batir".
- L3 (2026-12-08): Exploration (gentle-ai-explore): history on the client is the newest 100 sessions (`HISTORY_WINDOW`); history documents cannot be updated (rules `isUnchanged`), so records are computed on the client; sets may mix kg/lb and may lack reps or weight; detection point is `handleSetDone` in TrainingScreen.tsx.
