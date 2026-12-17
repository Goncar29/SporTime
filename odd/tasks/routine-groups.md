Objective: supersets and circuits inside routine stages (groups of exercises done back to back for N rounds, resting after each round), with exercise reordering in the editor (feature 7 of the roadmap in Engram `sportime/backlog`).
Branch: feat/routine-groups, from main at b8fe4cd. Agent shell: binaries in `node_modules/.bin`; Playwright needs `env "PROGRAMFILES(X86)=C:\Program Files (x86)"`, node_modules/.bin on PATH and `--workers=1`; before e2e check `netstat -ano | grep :4173`. Before any deploy, check the build contains the new UI text (a stale dist/ shipped once, history-session-edit L16).
Exploration map: Engram `sportime/feature-7-supersets-map` (see L2). Stored routines: one string of tab-separated 6-field lines per stage, validated by literal regexes in firestore.rules; sanitizers drop unknown keys/lines; shared copies require exactly 6 fields; the inbox copy has about one stage of headroom on the rules 1000-expression budget.

## Specs

- S1. What (user's answer): "Superseries y circuitos: un grupo de ejercicios que se hacen seguidos, con N vueltas (rec.)"
- S2. Group definition (user's answer): "Grupos dentro de una etapa (A1/A2, B1/B2…): más flexible, cambia el formato y las reglas"
- S3. Rounds (user's answer): "El grupo tiene un número de vueltas (ej. 3 vueltas) (rec.)"
- S4. Rest (user's answer): "Sin descanso entre ejercicios; un descanso del grupo al terminar cada vuelta (rec.)"
- S5. Training (user's answer): "Pasa solo al siguiente ejercicio del grupo (A1 → A2 → A1…), y descansa al cerrar la vuelta (rec.)"
- S6. Sharing (user's answer): "El agrupamiento viaja al compartir (más trabajo en reglas) (rec.)"
- S7. History (user's answer): "Igual que hoy: cada ejercicio con todas sus series (récords y progreso no cambian) (rec.)"
- S8. Editor (user's answer): "Agregar también reordenar ejercicios en el editor (hoy no se puede; útil para armar grupos)" = yes
- S9. Verification (standing user rule, data-export L6): "como siempre tendremos en cuenta si es necesario realizar pruebas adversariales, a su vez no confies en los test en verdes, debes de demostrar la evidencia de que funciona correctamente"

Decisions (agent, not user requirements):

- D1. Exercise lines keep their exact 6-field format (old apps and old receivers keep reading every exercise). Groups are stored in a separate optional key, so an old app at worst ignores the grouping and drops it on its next save, never an exercise. Prefer one routine-level key (for example `groups`, a compact string like `stage:from-to:rounds:rest;…`) over a per-stage key so the rules pay one extra check per routine, not per stage (inbox budget, L2); the T1 worker confirms the exact encoding and limits against the rules budget.
- D2. A group is 2..15 contiguous exercises of one stage; groups never overlap; rounds 1..20 (the per-exercise set cap); group rest 0..3600 s like exercise rest. Inside a group each exercise's own rest is not used during training (S4); exercises outside groups behave exactly as today.
- D3. Reordering moves exercises within a stage (up/down, keyboard accessible); moving an exercise into, out of, or across a group updates or removes the group so stored groups stay valid; removing an exercise shrinks its group and drops a group left with fewer than 2 exercises.
- D4. Training: within a group, logging a set advances to the next exercise of the group; after the last exercise of a round, the group rest starts and the next round begins at the first exercise; after the last round, it moves on to the next exercise after the group. Manual prev/next still works. The in-progress training saved on the device keeps reading the old format.
- D5. Sessions stay a flat list of exercises with their sets (S7); records, progress, calendar, export and session detail are unchanged.
- D6. Firestore rules (routines and inbox copies) accept the new optional key with a strict pattern; rules ship before clients write groups (user deploys). Risk items 1 (stored format), 2 (rules), 3 (shared-copy contract across app versions) -> own commits, independent verify.

## Tasks

- [x] T1 (S1-S4, S8, D1-D3) Domain: group model, encoding/decoding with legacy compatibility, validation and limits, reorder/remove helpers that keep groups valid; measure the rules budget impact of the chosen encoding. Route: worker, test-first. Commit: see L4
- [ ] T2 (S2, D1, D6) Routine storage + rules + rules tests (routines collection). Route: worker, test-first; risk 1, 2 -> own commit + verify. Commit:
- [ ] T3 (S6, D1, D6) Sharing: shared copy carries groups, inbox rules, budget test, old-receiver compatibility. Route: worker, test-first; risk 2, 3 -> own commit + verify. Commit:
- [ ] T4 (S1-S4, S8, D2, D3) Editor (reorder exercises, create/edit/remove groups with rounds and rest) and RoutineView (A1/A2 labels, rounds, group rest), i18n. Route: worker, test-first. Commit:
- [ ] T5 (S4, S5, D4, D5) Training flow: auto-advance within groups, group rest after each round, next exercise after the last round, in-progress persistence compatible. Route: worker, test-first. Commit:
- [ ] T6 (S1-S9) e2e (fake + emulator), adversarial checks, README. Route: worker + parent. Commit:

## Log

- L1 (2026-12-17): User: "comenzamos con la feature 7" (roadmap feature 7: supersets/circuits in routines).
- L2 (2026-12-17): Exploration (gentle-ai-explore) on main b8fe4cd: routine.ts ROUTINE_LIMITS :5-24, Exercise :30-46 (no sets target/rounds/grouping), stored lines :86-106, exerciseFromLine :404-406 (5 or 6 fields else null), sanitizeStage :476, sanitizers drop unknown keys :483-509, toStoredRoutine :516-531; rules isExercises :130-135, isStage :141, isRoutine :192, routines block :391-399; sharing sharedCopy.ts :209-221/:286 (exactly 6 fields), rules isSharedExercises :285-290 (near the 4096-char regex limit), isSharedStage :295, isInboxCopy :343, budget comments :283/:337; RoutineEditor.tsx no reordering, add appends :272-285; training.ts startTraining :37-50, logSet :61, moveTo :71, finishTraining :77-94, parseTraining :139 strict, restTimeline :163; TrainingScreen handleSetDone :258-274 rest after every set, manual moveBy :223-241; tests routine.test.ts :389-520, rulesAgreement.test.ts, sharedCopy/receivedCopy tests, firestore/*.rules.test.ts (block test measures the budget), training tests, e2e training/routines-helpers/qr-share/plates.
- L3 (2026-12-17): Design form submitted: S1-S8 (all recommended options except S2, where the user chose groups inside a stage), no notes.
- L4 (2026-12-17): T1 worker: src/routines/domain/groups.ts. Routine-level optional key `groups` = `stage:first-last:rounds:rest` joined by `;` (0-based, no leading zeros, stage 0-9, exercise 0-14, rounds 1-20, rest 0-3600, max 70 groups / 1119 chars), omitted when empty; exercise lines unchanged byte for byte. groupError order stage, range, size (2-15), rounds, rest, overlap. Sanitizer: malformed string drops all groups, keeps exercises; a bad group alone is dropped; groups follow dropped/capped exercises and stages by original position (followGroups). Editor helpers: moveExercise (swap inside the same group or both ungrouped; at a group edge moving outward leaves the group in place; an ungrouped exercise next to a group joins it in place), removeExercise, removeStage, addGroup/updateGroup refuse overlaps, removeGroup, groupAt. Rules pattern STORED_GROUPS (243 chars, no anchors/backslashes) for isRoutine and isInboxCopy hasOnly + optional matches; estimated a fixed 3-5 expressions per write; the inbox `fit > 10` stages budget still needs the emulator (T3). Group restSeconds required (0 allowed). RED: module missing + 5 routine tests; GREEN vp test 1810, vp check pass.
