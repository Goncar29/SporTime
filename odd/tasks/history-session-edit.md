Objective: open a past session from History as its own screen with a routine-like table, and edit past routine sessions to fix what the user forgot to log (feature 6 of the roadmap in Engram `sportime/backlog`).
Branch: feat/history-session-edit, from main at f885526. Agent shell: binaries in `node_modules/.bin`; Playwright needs `env "PROGRAMFILES(X86)=C:\Program Files (x86)"` and `--workers=1`; before e2e check `netstat -ano | grep :4173` and stop any leftover preview (it serves stale builds).
Exploration map (2026-12-15, Engram `sportime/feature-6-history-edit-map`): see L2. Reverses the earlier decision "History entries stay immutable" (sportime-v1.md L18, edit-saved-workouts.md S3) by the user's explicit answer (S1).

## Specs

- S1. Immutability (user's answer): "Sí, se pueden editar sesiones pasadas (cambio de reglas + deploy tuyo)"
- S2. Editable kinds (user's answer): "Solo sesiones de rutina"
- S3. Editable fields (user's answer): "Reps, peso y unidad de cada serie", "Agregar / quitar series", "Agregar / quitar ejercicios", "Nombres de ejercicios", "Fecha y hora", "Duración"
- S4. Where the detail opens (user's answer): "Pantalla propia al tocar la sesión (desde Sesiones y Calendario)"
- S5. Table shape (user's answer): "Una fila por ejercicio (como en Rutinas)"
- S6. Confirm on save (user's answer): "Pedir confirmación al guardar cambios" = yes
- S7. Edited mark (user's answer): "Marcar la sesión como \"editada\" (guarda editedAt)" = yes
- S8. Records (user's answer): "Se recalculan retroactivamente (aceptado)"
- S9. Offline (user's answer): "Sí, con la cola offline (como la biblioteca de rutinas)"
- S10. Verification (standing user rule, data-export L6): "como siempre tendremos en cuenta si es necesario realizar pruebas adversariales, a su vez no confies en los test en verdes, debes de demostrar la evidencia de que funciona correctamente"

Decisions (agent, not user requirements):

- D1. The user's request says "visualizar cuales fueron esas actividades" for routines and timers, so both kinds open the detail screen; timer sessions show their stored config read-only (S2 keeps them non-editable).
- D2. Edits keep the stored shape and limits (150 exercises, 20 sets per exercise, existing reps/weight/unit validation via the RoutineEditor parsing rules); a session keeps at least one exercise. Date/time cannot be in the future; duration is a positive whole number of minutes/seconds within the existing activeMs range.
- D3. Saving writes the whole session (same document id, full replace through the outbox like `put`) plus `editedAt` as client milliseconds (a number like `finishedAt`, not `serverTimestamp()`: held drafts live as JSON in the localStorage outbox and are re-sent with `setDoc`); `editedAt` is optional in the routine-session shape (so a still-held session revised before its first send passes create) and must be >= `finishedAt`; Firestore rules allow update only by the owner, only when both the stored and the new document are routine sessions and the new one carries `editedAt`; timer entries stay immutable (identical rewrites still allowed); delete unchanged. Rules tests replace the immutability assertions accordingly. Risk items 1 (rewriting stored data) and 2 (rules) -> own commit, independent verify, user deploys rules.
- D4. Derived views (records, progress, calendar, streak, export) recompute from the edited history (S8); export includes `editedAt` when present.

## Tasks

- [x] T1 (S2, S3, D2) Domain: session edit draft (from a stored routine session), validation and conversion back, optional `editedAt`, logged-reps parser moved to the domain. Route: worker, test-first. Commit: 1a7c6a2 (slice boundary: 707 lines with the feature document; tests are ~60%)
- [ ] T2 (S1, S7, S9, D3, D4) HistoryLog port `update` and the fake (moved from T1: the fake does not typecheck without the port, and the port not without Firestore), Firestore update with outbox (like firestoreRoutineLibrary), `editedAt`, rules + rules tests, export field. Route: test-first; risk items 1, 2 -> own commit + gentle-ai-verify. Commit:
- [ ] T3 (S4, S5, D1) Session detail screen opened from Sessions and Calendar: table one row per exercise, timer config read-only, "editada" mark, i18n. Route: test-first. Commit:
- [ ] T4 (S3, S6, S7) Edit mode on the detail screen: edit fields, add/remove sets and exercises, date/time, duration, confirm dialog, errors, i18n. Route: test-first. Commit:
- [ ] T5 (S1-S10) e2e (fake backend + emulator), adversarial checks, README, evidence. Route: parent + worker. Commit:

## Log

- L1 (2026-12-15): User's request verbatim: "hoy en dia tenemos el historial con los ejercicios y actividades que un usuario realizo tanto como de rutinas como de timers, pero dentro del historial solo visualizamos datos del titulo de la actividad, fecha con hora, tiempo de duracion y cuantos ejercicios y series, estaria bueno que el usuario pudiera visualizar cuales fueron esas actividades como si fuese la misma tabla de la rutina y que tenga opcion de editar en caso de algun error del mismo usuario que olvido registrar". Later: "eso dejalo como feature 6 ya que nos queda el numero 5 aun"; "no realices codigo aun".
- L2 (2026-12-15): Read-only exploration: SessionRow.tsx:25-55 (rows not tappable; delete in HistoryScreen.tsx:180-206 with ConfirmDialog; TrainingCalendar reuses SessionRow); routine session shape routineSession.ts:18-37 (no routine id, notes, rest or start time); RoutineView.tsx StageTable/ExerciseRows 236-371 (one row per exercise; reuse pattern/CSS); RoutineEditor.tsx editing pattern (parseWeightInput null=invalid); HistoryLog port has no update, precedent firestoreRoutineLibrary.ts:160-184 (outbox.revise then updateDoc, explainRefusal), fakeStoredList has update; firestore.rules:428-433 history update only if isUnchanged(), isHistoryEntry 57-63, isRoutineSession 71-78; rules.test.ts:159 and :488 assert immutability.
- L3 (2026-12-16): User: "Dale comenzamos con la feature 6". Design form submitted: S1-S9 (every option chosen, all editable fields, no notes).
- L4 (2026-12-16): Re-exploration (gentle-ai-explore) on main f885526: historyEntry.ts:6-63 (union, MAX_ACTIVE_MS, parseHistoryEntry), routineSession.ts:12-152 (SESSION_LIMITS, stored exercises as one `name\tsets` line per exercise, sanitizeSession, toStoredRoutineSession), finishedAt/activeMs are ms numbers; parseWeightInput routine.ts:270-277, logged reps parser is private parseSetReps TrainingScreen.tsx:70; HistoryLog port ports.ts:8-25 (no update), firestoreHistoryLog.ts:54-163 (withOutbox, setDoc put, remove = cancel + deleteDoc, listAll merge), fakeHistoryLog.ts:5-22, fakeStoredList.update :43-51, outbox.revise outbox.ts:216-220, precedent firestoreRoutineLibrary.ts:81-93/160-182; rules :57-78 shapes, :371-373 isUnchanged, :428-433 history block, bodyLog updatedAt :453; rules tests rules.test.ts:121/151-166/246/488-493; export.ts:20-30/176-184; HistoryScreen.tsx:85/164-206, SessionRow.tsx:7-55, TrainingCalendar.tsx:17/69/168-180, App.tsx:175-197/704-/725-732/755/1035-1040, RoutineView.tsx:237/322 + module CSS, ConfirmDialog defaults to delete wording. D3 refined: editedAt is client ms (serverTimestamp would not survive the JSON outbox nor the create rule on resend).
