# Gym mode, and a running timer that is not lost

Objective: follow the timer or the rest without the phone locking, and find it where it should be if the phone closed the app.
Branch: feat/gym-mode, from main at d1ac193 (the version in production). Roadmap, "Next", item 1.

## Specs

- S1. Roadmap, agreed with the user: "**Lock-screen timer** (Media Session API)." Replaced by S2, after the research in L2.
- S2. What to build (user's choice): "Modo gimnasio (recomendado)": "Pantalla casi negra con la cuenta en grande; tu música y los avisos siguen".
- S3. As it was explained to the user: "El modo gimnasio agregaría la pantalla oscura, los números grandes y protección contra toques accidentales."
- S4. If the phone closes the app with a timer or a rest running (user's choice): "Sí, incluirlo (recomendado)": "Primero lo reproduzco; si se confirma, se recupera con el tiempo correcto al volver".
- S5. User, standing rule: "cuando veas que los test salen en verdes no confies, hay que tener evidencia de que todo salga correctamente".

- S6. A timer that reached its end while the app was closed (user's choice): "Preguntar si guardarlo (recomendado)": "\"Tu Tabata terminó a las 18:42. ¿Guardarlo en el historial?\"".
- S7. Entering gym mode (user's choice): "Un botón, y recuerda tu elección (recomendado)": "Lo tocás una vez y los próximos temporizadores y descansos ya se abren así".
- S8. Leaving it to pause or exit (user's choice): "Mantener apretado 1 segundo (recomendado)": "Difícil de activar sin querer y fácil con las manos transpiradas". The question said: "En modo gimnasio los toques no hacen nada."
- S9. The screen between sets (user's choice): "Sí, todo el entrenamiento (recomendado)": "No tenés que desbloquear el teléfono para anotar cada serie; gasta más batería".
- S10. Told to the user without objection: on return the app offers "Retomar" or "Descartar", as with a training; time goes on while closed, and a paused timer stays paused; gym mode serves the timer and the rest, "con los números en el color de cada fase sobre negro".

## Decisions (agent-owned)

- D1. The running timer is kept on this device, per account, in localStorage, written when it starts, pauses, resumes, skips or marks, never on each tick: its config and session are enough. What is read is validated whole or dropped. It is erased when the timer is finished and recorded, exited or discarded, and with the account's copy on sign-out and account deletion. The privacy text names it.
- D2. It is offered, never opened by itself: sound needs a tap. The tap on Resume unlocks it, and no cue from before that moment plays.
- D3. Finished while closed: its real end is calculated from the saved session, and the history entry carries that time, not the time of return. Saving it can never make two entries, also if the app closes midway. Not saved while running: a timer resumed and finished later is recorded as always.
- D4. A stopwatch or other open-ended timer has no end: it is offered with the time it has reached. A phone clock set backwards never gives a negative time.
- D5. The rest is kept apart from the training, whose stored format does not change. Resuming the training resumes its rest where it should be; if it ended meanwhile, nothing is shown and no cue plays. A rest without its training is dropped.
- D6. Two tabs: a timer running in one is not offered in another, nor recorded twice.
- D7. Gym mode is its own help topic, as the topics of timers and training are full; recovery goes in the text of those two.
- D8. Locked, no control acts by touch, click or a stray key; holding 1 s anywhere unlocks, with visible progress and an instruction on screen. The same must be possible with the keyboard and a screen reader, without trapping them. The phone's own buttons and gestures cannot be blocked, and the help says so.
- D9. The digits move a little from time to time, to spare OLED screens.
- D11. Each run is kept apart, so a new timer, here or in another tab, never replaces one not answered nor another's copy: it is offered again once nothing runs, one at a time, the oldest first. Only an answer, its end recorded here, or erasing the account's copy removes it.
- D12. After a sign-out in another tab, this one keeps neither the training nor its rest any more, as with the timer. A kept timer dropped for being unreadable leaves a warning in the console, without its contents.

## Tasks

- [x] T1 (S4, S6, S10, D1-D6) Keep a running timer and rest across the app being closed; offer, resume, save or discard; sign-out, privacy, help text, README, e2e. Route: worker, test-first. Commit: the one that holds L6
- [x] T1b (S4, S6, D11, D12) Follow-ups of the native review of T1 (L7). Route: the same worker, test-first. Commit: the one that holds L8
- [x] T2 (S9) The screen stays on during the whole training. Route: worker, with T3, as both change the training screen, test-first. Commit: the one that holds L10
- [x] T3 (S2, S3, S7, S8, S10, D7-D9) Gym mode for the timer and the rest, its setting, help, What's new, README, e2e. Route: worker, with T2, test-first. Commit: the one that holds L10
- [x] T4 (S5) Independent verify, native review if due, pruebas, evidence at phone size, PR. Route: parent. Evidence: L11-L16

## Log

- L1 (2026-12-27): The user: "continuemos", on the roadmap order agreed on 2026-12-22.
- L2 (2026-12-27): Research by gentle-ai-explore, from documentation and the source of Chromium and WebKit; nothing tried on a phone.
  - A lock-screen card needs media that takes the audio focus on Android and the playback session on iOS: both stop the user's music.
  - Hidden silent pages freeze after about a minute; scheduled notifications were abandoned; a push needs an outside scheduler, as Spark has no functions, and stores the user's rest times there.
  - The screen wake lock works in Chrome, in Safari 16.4 and in installed iOS apps since 18.4, and the app already holds it while a timer runs.
  - A finding about today's app: WebKit maps `transient` to the category of `ambient`, so on iPhone the cues should mix with the music without lowering it, and the silent switch may mute them. Not tested: no iPhone (audio-over-music S10).
- L3 (2026-12-27): The user answered the questions quoted in S2 and S4.
- L4 (2026-12-27): Reproduced by the parent on 6f9471a with a temporary Playwright spec: a Tabata and a stopwatch at 0:30, page reloaded: the home screen, no timer, no offer to resume, localStorage empty. For the rest, e2e/training.spec.ts already asserts "Its rest is not resumed", which T1 changes.
- L5 (2026-12-27): The user answered the questions quoted in S6-S9.
- L6 (2026-12-27): T1 by gentle-ai-worker, test-first; its code read by the parent.
  - Each run has an id, which is its history entry's id too, so recording it again is still one session. It is erased once this device holds the entry; closed between a finish or a Save and that, the next start records it without asking.
  - The rest is kept apart from the training, under its own key. Tabs tell each other with Web Locks; without them a timer may be offered twice, and is still one session.
  - RED: 67 tests in all. 29 rules broken on purpose, all caught. Checks reported: vp check clean, unit 3685/3685, e2e 143/143, emulator 104 of 105: muscle-corrections.spec.ts:115 reloads offline before the service worker is ready, and fails on the base commit as well (6 of 24 runs).
  - Known limits: one timer is kept per account, so a new one replaces an offer not answered; a page only suspended, not closed, still records the time of return as its end, as before.
- L7 (2026-12-27): Native review of 40e8456 (risk, resilience, reliability): approved, with 4 warnings and 1 suggestion, none blocking: a new timer, or one in another tab, replaces the only copy kept, also one waiting for "save it?" (R1-001, R3-001, R4-001); the rest can be written after a sign-out in another tab (R3-002); an unreadable timer is dropped without a trace (R4-002). All to be fixed in T1b, as losing one unasked goes against S6.
- L8 (2026-12-28): T1b by the same worker, cut once by a restart of the app that runs it and resumed; its code read by the parent.
  - A key per run and account; the next offer comes after an answer or on leaving a timer. Resumed ones keep their place in the order.
  - RED: 11 app tests and the privacy text. The store's tests were written with the code, so mutations prove them: 24 rules broken, one not caught at first and now tested.
  - Checks reported, all after the cut: vp check clean; unit 3696/3696 on a second run, the first having a 5 s timeout in HistoryScreen.test.tsx:444, untouched here, which then passed 3 of 3 alone; e2e 145/145; emulator signOut, account and created-removals 45/45.
- L9 (2026-12-28): Native review of 1e750a3 (risk, resilience, reliability): approved, nothing blocking. R1-001 and R4-001, the key of 40e8456 left behind: it does not apply, as that commit was never deployed anywhere. R3-001, a timer cut short could be sent twice under its one id if a read falls between: fixed with T2 and T3.
- L10 (2026-12-28): T2 and T3 by gentle-ai-worker, test-first; its code and its screenshots at 320x568, 390x844 and 844x390 seen by the parent.
  - It locks with every new timer or rest, on "Bloquear" and on resuming a paused timer, never by itself with time. "Desactivar modo gimnasio" is on every unlocked screen. The choice stays after signing out, as the sound settings do.
  - After the hold an unseen cover stays until the finger is lifted, so nothing under it is pressed. When a timer or rest ends locked, it stays 1 s at least.
  - The unlock button is transparent to pointers, so a click on it can only come from assistive technology, which unlocks at once. Tools that fake a real touch are ignored as any touch.
  - The wake lock counts who wants it: the end of a rest no longer drops the training's.
  - RED: 5 for T2, 34 for T3, and the layout at 320 px and 844x390. None seen for the setting's parser and the digits' shift, written with their code; mutations cover them. 38 rules broken on purpose, all caught in the end, two after a stronger test.
  - Checks reported: vp check clean, unit 3758/3758, e2e 166/166, emulator signOut 16/16. Not proven: a real phone, iOS, a real screen reader.
  - The security guard of the app that runs the worker stopped one command for the text "event.key", taken for a key file; the user, asked, approved writing the source with the edit tool. No key file was read.
- L11 (2026-12-28): The commit of L10 was too big for the native review, so it was split in two before leaving this machine, with the same final tree: 513f6c1 (the locked screen, its setting, help and texts) and 52fa9c5 (its use in timers and trainings, the screen on). Each reviewed for resilience and reliability: approved, nothing blocking.
  - Fixed: without container units (iOS before 16) the digits would have been small, as the fallback was overridden (R4-001); two tests for turning it off and on again in the same run, for a timer and a rest, which fail when the lock is taken out; the e2e of the short hold leaves more margin on a slow machine.
  - Not fixed, as they come from the split: the help before the feature, and the component without its tests in the first half.
- L12 (2026-12-28): Independent verify by gentle-ai-verify on 07a460d: no release blocker; incomplete, its budget ended before the mutations and with the emulator suite at 19 of 107.
  - Recovery: 300 of 300 random sequences and 30 of rests agree with an oracle of its own; the page killed at 6 steps each of Finish, Save and a natural end, always one session. Sign-out and deletion: 8 of 8 cases with another tab, nothing left. 272 random touches on the locked screen did nothing. With gym mode off, its 218 sounds, voices and vibrations equal those of production; unit 3753 of 3760, the 7 others also failing in a copy of production for its linked dependencies and passing in the real tree; e2e 166/166.
  - Fixed: a session ended by the provider under a running timer left the screen on until a reload (S9), and the timer was not offered on signing in again until then (S4). RED 2, GREEN 97 in the three files.
  - Accepted: two tabs tapping Resume at the same instant both run it, recorded once; signing out erases a timer not answered, as the privacy text says; the gym mode's button takes some 60 px.
- L13 (2026-12-28): What L12 left unrun, by the parent on 72d6e6f. Emulator 106 of 107, the other being muscle-corrections.spec.ts:115 (L6); unit 3761 of 3762, the other a 5 s timeout of SessionDetail.test.tsx, known in the roadmap, 36/36 alone.
  - 56 rules broken on purpose: 42 caught by the unit tests and 4 more by the gym mode's e2e or the emulator. Tests added for three of the other 10, each seen failing without its rule: the hold as the page is left, a recording while another tab signs out, and a timer running in another tab in the production wiring (emulator signOut 17/17).
  - Not caught, 7: four about when a tab lets go of a lock or takes it, which can at most delay an offer or send a session again under its one id; the lock's mode; a key heard by what is under the cover; and the second erasing on deletion, which only matters if another tab writes in between.
- L14 (2026-12-28): Native review of 72d6e6f and 8f0dfcd (resilience, reliability): approved, one suggestion on a test helper that no test is affected by. hosting:pruebas serves 8f0dfcd (index-BCGSAdfr.js, 113 files identical to the build). Next: evidence at phone size with the user signed in, the user's own phone, PR.
- L15 (2026-12-28): On hosting:pruebas, Brave at 390x844 with real touch events on a temporary profile the user signed in, deleted afterwards, against the real Firestore: 18 of 18 checks, two scripts of mine failing in between by closing the browser and by using a closed tab.
  - The whole browser closed by mistake with a locked Tabata running: opened again, "¿Retomar tu Tabata? Va por 01:09."; later, "Tu Tabata terminó a las 21:43. ¿Guardarlo en el historial?", and Guardar added one session at 21:43, still one after opening again. It was deleted, and the user's 9 sessions are the same.
  - A stopwatch closed for some 10 s came back at 22 s, 22.6 by the clock; a rest at 84 s, 83.3 by the clock, locked both. Taps on the locked screen did nothing: 6 on a timer, 20 on a rest, with no set logged. With the browser's real wake lock, one is held for the whole training, also with no rest, and none after leaving.
  - Not proven: a real phone, with music and the screen left alone: asked of the user.
- L16 (2026-12-28): Asked to try it on the phone with music, and to answer "dale" if all was well, the user: "dale". PR #60.
- L17 (2026-12-28): PR #60 merged by the user as ac44baa with green CI, and live the same day: 113 files identical to the build, the same bundle as pruebas (index-BCGSAdfr.js).
