# Estimated 1RM and volume over time

Objective: the Progress chart of an exercise, which shows only the heaviest set of each session, can also show its estimated 1RM and its volume.
Branch: feat/progress-over-time, from main at 473a550 (the version in production). Roadmap, "Next", item 1.

## Specs

- S1. Roadmap, agreed with the user: "**e1RM and volume over time** per exercise. Progress shows only the heaviest set today."
- S2. What to show (user's choice): "Peso, 1RM estimado y volumen (recomendado)": "Un selector para cambiar entre los tres en el mismo gráfico".
- S3. Volume (user's choice): "Peso × repeticiones, todas las series (recomendado)": "Es la forma habitual: 3 series de 10 con 60 kg son 1800 kg. Las de calentamiento también suman".
- S4. How far back (user's choice): "Las sesiones ya cargadas (recomendado)": "Como hoy: las 100 más recientes, rápido y también sin conexión".
- S5. User, standing rule: "cuando veas que los test salen en verdes no confies, hay que tener evidencia de que todo salga correctamente".

## Decisions (agent-owned)

- D1. The weight view stays exactly as it is, and is the one shown first.
- D2. The estimated 1RM of a session is the best of its sets, with the formula of the personal records (`estimatedOneRepMax`), so the highest point of the chart is the record shown below it. Sets without reps, or without a weight above 0, do not count.
- D3. The volume of a session adds weight × reps of every set that has both, from every time the exercise was done in it, supersets and circuits included. Mixed kg and lb are added without rounding each set; only the total is rounded.
- D4. The unit is the one the weight view uses for that exercise, so changing the view never changes it.
- D5. A session without what a view needs has no point in it. With one point it is said, not charted, as today; with none, the view says why. The exercise list does not change with the view.
- D6. The view chosen stays while the exercise changes, and is not stored. The control follows the one of History's own views (Sessions, Calendar, Progress), told apart from it by name.
- D7. Numbers are written as the weight view writes them. The text alternative of the chart says what is charted. "From your last N sessions" stays in every view.
- D8. No change to stored data, rules, records, the export or training. The help topic of Progress explains the three views, that the 1RM is an estimate, and that warm-up sets add to the volume.

## Tasks

- [x] T1 (S1-S4, D1-D8) The calculations in the domain, the control and the three views in Progress, texts, help, What's new, README, e2e. Route: worker, test-first. Commit: the one that holds L2
- [x] T2 Independent check against the records, pruebas, evidence at phone size, PR. Route: parent. Evidence: L2-L4

## Log

- L1 (2026-12-26): The user agreed to the feature in the roadmap of 2026-12-22 and, after #56, answered the questions quoted in S2-S4.
- L2 (2026-12-26): T1 by gentle-ai-worker, test-first; reviewed by the parent.
  - `exerciseProgress` in src/history/domain gives the three measures over the records' own functions; History's row of views became the shared `ViewSwitch`; `LineChart` widens its left margin only for values over 9 characters.
  - RED: 30 domain, 28 screen, texts, help and news. Checks: vp check clean; unit 3449/3449; e2e 104/104. No existing test of the weight view, the records or the body log changed.
  - An oracle written apart by the parent agreed in 20,000 random histories, kg and lb mixed.
  - Agent-owned: a set with weight 0 adds 0 to the volume; a session that ties the record is drawn with the record's value, as rounding from lb could write it 0.1 higher; the view goes back to Weight on leaving Progress, as the exercise did.
- L3 (2026-12-26): Native review of 014a33f approved; its two suggestions on naming and the view switch are applied (7a50506). Independent verify at 7a50506: fit for release, no regression. 208 of 208 screenshots of History and My body byte-identical to production with the new control hidden; on screen, the highest estimated 1RM equals the record in 3,870 cases; 29 of 35 mutations caught by unit tests. Its two proposed tests, on live updates and the chart's margin, are added.
  - Accepted, low: a session that nearly ties a record in the other unit can read 0.1 apart between Weight and Estimated 1RM.
- L4 (2026-12-26): On hosting:pruebas at b1fed75 (index-uAwVq4cJ.js, 111 files identical to the build made from that commit), Brave at 390x844 on a temporary profile the user signed in, deleted afterwards, against the real Firestore: 5 of 5, reading only. The three views of the user's 12 exercises with weight say what their own 7 routine sessions add up to, taken from the app's JSON export and calculated apart: 18 charts, 18 single sessions, and in all 12 the highest estimated 1RM is the record on screen. It fits 320 and 390 px, works offline, and What's new tells of it once. Not proven: a phone, Safari.
