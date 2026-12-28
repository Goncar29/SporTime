# Weekly volume per muscle

Objective: see on the body map how many sets each muscle got in a week, against the week before.
Branch: feat/weekly-muscles, from main at 771d481 (the version in production). Roadmap, "Next", item 1.

## Specs

- S1. Roadmap, agreed with the user: "**Weekly volume per muscle**: the muscle map over a week."
- S2. Where (user's choice): "En Historial → Progreso (recomendado)": "Arriba del gráfico por ejercicio, junto al resto de tu evolución".
- S3. What is counted (user's choice): "Series por semana (recomendado)": "Lo más usado para planificar. Secundarios a la mitad, como en el mapa de cada sesión".
- S4. Which weeks (user's choice): "Esta semana y las anteriores (recomendado)": "Con flechas para ir hacia atrás y comparar con la semana previa".
- S6. After seeing it on the test site, how long it should be (user's choice): "Lista corta, con botón para ver todos (recomendado)": "El mapa y los 5 músculos más trabajados; un botón muestra el resto".
- S5. User, standing rule: "cuando veas que los test salen en verdes no confies, hay que tener evidencia de que todo salga correctamente".

## Decisions (agent-owned)

- D1. The week runs Monday to Sunday in local time, as the streak does (`weekStart`), and a session counts in the week it finished. Only routine sessions have exercises. It opens on the current week.
- D2. The sets of all the week's sessions go through the same calculation as one session's (`sessionMuscleLoad`): 1 per set for a primary muscle, 0.5 for a secondary one, with the user's corrections. So a week with one session shows what that session's detail shows, and a week is the sum of its sessions.
- D3. The color is against the most worked muscle of the week shown, as in a session, with the same legend. The numbers say the rest: it is not a judgement of how much is enough.
- D4. Below the map, a visible list of the muscles worked, most first, each with its sets and those of the week before ("semana anterior: 10"), not a difference: the current week is not over, and a minus would read as a loss. A muscle worked only the week before is listed too, with 0. The ones not worked in either week are named in one line.
- D5. Tapping a muscle shows its exercises and sets that week, as in the session; unrecognised exercises are listed with their ✎. It is the session's own component, made general, not a copy, and the session's detail does not change.
- D6. Arrows go week by week, from the current one back to the oldest with loaded sessions, and never forward past today. The week is named by its dates; the current one says it is this week. A week without routine sessions says so, and the arrows stay.
- D7. Only the sessions already loaded are used, as in the rest of Progress. A week that may lack older sessions says it is partial, and one is not compared with a week before that may be partial or not loaded.
- D8. No change to stored data, rules, export, records or the chart by exercise. Without any routine session, Progress is as today.
- D10. The 5 most worked muscles are listed, and a button shows the rest or hides them (S6); 6 are shown as they are. It stays as left while Progress is open, is not stored, and the line of the ones not worked is always there.
- D9. Help: the topic of Progress gains this, and a What's new entry with the day it ships.

## Tasks

- [x] T1 (S1-S4, D1-D9) The week in the domain, the general component, the week in Progress with its arrows, texts, help, What's new, README, e2e. Route: worker, test-first. Commit: the one that holds L2
- [x] T2 Independent verify, native review, pruebas, evidence at phone size, PR. Route: parent. Evidence: L3-L6

## Log

- L1 (2026-12-27): The user agreed to the feature in the roadmap of 2026-12-22 and, after #58, answered the questions quoted in S2-S4.
- L2 (2026-12-27): T1 by gentle-ai-worker, test-first; reviewed by the parent.
  - `muscleWeek` in the domain; the session's section became `WorkedMuscles`, which the session's detail and the week both use. The detail, the sessions and the calendar are identical to the base, DOM and pixels, in 48 states.
  - RED: 22 domain, 22 screen, 14 help and news. 13 rules broken on purpose, all caught. Checks: vp check clean; unit 3579/3579; e2e 134/134; emulator muscle-corrections 4/4 and my-exercises 1/1.
  - 100 sessions of 150 exercises: opening Progress takes 1.29 s, 1.24 before; changing week, 20 ms.
  - The chart by exercise starts 1069 px further down at 390x844: for the user to judge on the test site.
  - Agent-owned: an empty week shows its message only; the muscle chosen stays when the week changes; this week moves on by itself at midnight on Sunday; What's new lists each topic once, by its newest entry.
- L3 (2026-12-27): Native review of caa060f: approved; its one suggestion, a wrong year in two test fixtures, is applied. The user, asked after it was on the test site, chose the short list (S6). RED 2, GREEN 26 in its file.
- L4 (2026-12-27): About What's new on the phone, the user: "si note que al intentar hacer scroll la web de atras no hacia scroll, debe de estar bien". With one entry there was nothing to scroll inside.
- L5 (2026-12-27): Independent verify, resumed once after an account rate limit: fit for release. An oracle written before reading the code agreed on about 2,260 weeks on screen over 12 time zones; the session's detail, the calendar, the chart and the records match production in 4,279 states but for the help text. 36 of 45 mutations caught.
  - Fixed, with a test that failed first: a dialog open as the week ended on Sunday at midnight was left empty, and the focus went behind it.
  - Tests added for two rules that held without one: the week before when the clock goes forward, and midnight after going back and forward.
  - Not covered by a test, low: records and chart redrawing only with the history (checked by the verifier over 465 live updates).
  - Emulator 102/102 and unit 3582/3582 on 7a76ae2.
- L6 (2026-12-27): On 548e1ce: unit 3584/3584, e2e 135/135. hosting:pruebas serves it (index-DlrTc8lU.js, 111 files identical to the build made from that commit). Brave at 390x844 on a temporary profile the user signed in, deleted afterwards, against the real Firestore: 4 of 4, reading only. All 5 weeks from this one to the oldest, 2 of them without routines, have the sets the user's own sessions add up to, taken from the app's JSON export and calculated apart: 31 muscles beside those of the week before. With the short list the section takes 824 px in that week. Not proven: Safari, a screen reader; the user saw the version with the whole list on their phone.
- L7 (2026-12-27): The user merged #59 (d1ac193) after green CI. hosting:live serves it, its 111 files identical to the build of main.
