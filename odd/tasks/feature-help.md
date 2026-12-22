# Feature help and discovery

Objective: users discover and understand features without being told. The work starts with supersets and the muscle map, on one shared help system that other features can join later.
Branch: feat/feature-help, from feat/muscle-map at 6138fb2. Merge main into it once #48 is merged, so that its PR targets main directly.

## Specs

- S1. User: "me gusto! y quedo muy bien el mapa muscular y los ejercicios, lo que si me gustaria hacer un ajuste es sobre la informacion al usuario, o sea existen las superseries pero si no te pido explicacion no hubiera sabido como hacerlo, como mejoramos eso?"
- S2. Mechanisms chosen (all four): "Novedades tras cada actualización", "Botón «?» junto a cada función", "Sugerencias en contexto", "Guía «Cómo usar» en Perfil".
- S3. Scope chosen: "Superseries y mapa muscular".

## Decisions (agent-owned, proposed to the user)

- D1. One help catalogue: each feature topic (`supersets`, `muscleMap`) has a short title, a one-line summary, the steps and an example, in EN and ES. The "?" dialog, the guide and What's new all read from it, so each text exists once.
- D2. "?" button: an icon button with the accessible name "Help: <topic>". It sits next to "Agrupar con el siguiente" in the routine editor, on a grouped routine's view, and next to the "Músculos trabajados" heading. It opens a dialog with the topic's summary, steps and example, which closes with Close or Escape and returns focus to the button.
- D3. Tips: at most one tip on screen; it shows once per device and goes away for good with its ×.
  - Supersets tip: in the routine editor, when a stage has 2 or more consecutive exercises and no group.
  - Muscle map tip: on the first session detail that shows the map, "Tocá un músculo para ver qué ejercicios lo trabajaron".
- D4. What's new: a list of entries `{id, topic}` kept in the code, newest first. After an update, if some entries are unseen on this device, a sheet shows them once (never during a workout or a training). Each entry has its summary and a "Cómo funciona" button that opens the topic's help. Closing the sheet marks the entries as seen. A device that has never seen any entry (a new install) gets no sheet, and its entries are marked as seen. Profile → Novedades lists every entry at any time. The first entries are supersets and the muscle map.
- D5. Guide: Profile → "Cómo usar" lists the topics from D1, and each one opens its help.
- D6. Storage: what was seen and dismissed is kept per device in localStorage (key `sportime.help`), with no Firestore and no account data. A missing or broken value means "nothing seen".

## Tasks

- [x] T1 (S2, D1, D2, D3, D6) Help catalogue (EN/ES texts for supersets and muscleMap), the localStorage store, the HelpButton and its dialog, the Tip component; unit tests. Route: worker, test-first. Commit: see L2
- [ ] T2 (S2, S3, D2, D3) Wire it into the routine editor and view (supersets "?" and tip) and into the session detail (muscle map "?" and tip); tests and e2e. Route: worker, test-first. Commit:
- [ ] T3 (S2, D4, D5) What's new (the one-time sheet and the Profile list) and the "Cómo usar" guide in Profile; README; tests and e2e. Route: worker, test-first. Commit:

## Log

- L1 (2026-12-22): The user's request, verbatim: "me gusto! y quedo muy bien el mapa muscular y los ejercicios, lo que si me gustaria hacer un ajuste es sobre la informacion al usuario, o sea existen las superseries pero si no te pido explicacion no hubiera sabido como hacerlo, como mejoramos eso?". The agent proposed four mechanisms (What's new, a "?" button, contextual tips, a guide in Profile), and the user chose all four and the scope in S2–S3.
- L2 (2026-12-22): T1 done by the worker (S2, D1, D2, D3, D6). New area `src/help/`: `domain/helpTopic.ts` (`HELP_TOPICS`, `HelpTopic`), `domain/helpState.ts` (`{ tips, news }`, `parseHelpState`: missing, broken JSON, a non-object or an array mean nothing seen; each list is read on its own and keeps non-empty string ids once), `application/helpProgress.ts` (read, `isTipDismissed`, `dismissTip`, `markNewsSeen`, each re-reading before writing so neither list is lost), `infrastructure/localStorageHelpStore.ts` (key `sportime.help`, blocked or full storage ignored), `ui/HelpStoreProvider.tsx` (defaults to localStorage, so T2 needs no wiring in main.tsx), `ui/HelpDialog.tsx` (on the shared `Modal`: title, summary as its description, numbered steps, "Example:" line, Close focused first; scrolls inside on a short screen), `ui/HelpButton.tsx` ("?" named "Help: <title>", `aria-haspopup="dialog"`, focus back to it after Close or Escape even when the click did not focus it, as in Safari), `ui/Tip.tsx` (`role="note"`, × named "Dismiss tip"/"Cerrar sugerencia", renders nothing once dismissed, optional `onDismiss` to move focus). Catalogue `help` in `src/i18n/messages/{types,en,es}.ts` with both topics and both tips; ES uses tú like the app, so D3's "Tocá" became "Toca". The "at most one tip on screen" rule of D3 is left to T2's placement. RED: `vp test run src/help` failed 5/5 files on missing modules. GREEN: `vp test run src/help src/i18n` 9 files, 100 tests passed. A mutation removing the focus return failed "closes with Close and gives focus back to the button", then was restored. `vp check --fix && vp check` exit 0 (466 files formatted, 384 linted/type-checked); `vp test run --testTimeout=60000` exit 0, 134 files, 2109 tests, no "Unhandled".
