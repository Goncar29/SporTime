# Welcome tour

Objective: a new user sees, once, what Sportime does and where to start.
Branch: feat/welcome-tour, from main at 029a868 (the version in production). Roadmap, "Next", item 1.

## Specs

- S1. Roadmap, agreed with the user: "**Welcome tour** for new users, reusing the guide's texts."
- S2. Format (user's choice): "3 o 4 pantallas cortas al entrar (recomendado)": "Qué es Sportime, el temporizador, las rutinas y el historial. Se puede saltar en cualquier momento".
- S3. Who sees it (user's choice): "Solo a cuentas nuevas (recomendado)": "Una vez por dispositivo. Los demás pueden verlo desde Perfil".
- S4. At the end (user's choice): "Ofrecer crear la primera rutina (recomendado)": "Un botón para crear una rutina y otro para ir directo a la app".
- S5. User, standing rule: "cuando veas que los test salen en verdes no confies, hay que tener evidencia de que todo salga correctamente".

## Decisions (agent-owned)

- D1. Four steps: what Sportime is, the timers, the routines, the history with its progress. Each has a title, one or two short sentences and a simple drawing from what the app already has (its icons, or small pieces in its style); no images to download and no dependency.
- D2. Texts come from the help catalogue where it says the same (titles and summaries of `timers`, `routines`, `history`), so each text exists once; only the first step and the buttons are new.
- D3. A new account is one created on or after the day this ships and at most 30 days ago, by the account's creation date, which What's new already uses. While it is unknown, nothing is shown. An account that existed before never sees it by itself.
- D4. Seen once per device: finishing, skipping, Escape and leaving for the first routine all mark it, in the list of dismissed ids that `sportime.help` already keeps, so no stored format changes and an older version open in another tab keeps it. Where nothing can be remembered (storage blocked or full), it is not shown by itself, as What's new does.
- D5. It never covers something in progress: a running workout or training, one to resume, a session that is ending, a deletion, a contact or routine being added from a QR or a link. It waits, and shows after. Never together with What's new in the same start: the tour goes first.
- D6. Buttons: "Saltar" on every step but the last, "Atrás" from the second, "Siguiente"; on the last, "Crear mi primera rutina" (the primary one) opens the new routine editor, and "Ir a la app" closes it. Where routines are not available, only the second.
- D7. In Profile, next to "Cómo usar", an item to see it again, for anyone. Seen from there it goes back to Profile at the end, and offers the first routine only to someone without routines.
- D8. Accessible: a dialog announced by its title, the step said ("Paso 2 de 4"), the focus moved with the step, keyboard and Escape, no motion for who asked for less. It fits 320×640 without scrolling where possible, in Spanish and English.
- D9. No change to stored data, rules, or what is sent to Google. No What's new entry: those are for existing users, and it is for new ones.

## Tasks

- [x] T1 (S1-S4, D1-D9) The tour, when it shows, the Profile item, texts, README, unit and e2e tests, and the emulator suite with new accounts. Route: worker, test-first. Commit: the one that holds L2
- [x] T2 Independent verify, native review, pruebas, evidence at phone size, PR. Route: parent. Evidence: L3, L4

## Log

- L1 (2026-12-26): The user agreed to the feature in the roadmap of 2026-12-22 and, after #57, answered the questions quoted in S2-S4.
- L2 (2026-12-27): T1 by gentle-ai-worker, test-first, resumed once after an account rate limit; reviewed by the parent.
  - `useWelcomeTour` decides when it shows; the shared dialog can move the focus to its title at each step, and counts the open ones, so the tour never lands on another. Seven other dialogs compared with the base in Chrome: same HTML, focus, Tab order and Escape.
  - RED: 55, and 3 for the date. 15 rules broken on purpose, all caught after two tests more. Checks: vp check clean; unit 3522/3522; e2e 112/112; emulator 102/102, with one spec that goes from a new account to its first routine.
  - The day it ships is `TOUR_SHIPPED`, now 2026-12-27 as the work went on past the 26th: move it if it ships another day. The privacy text says what the date is used for.
  - Agent-owned: the last step adds the summary of `progress`; the first routine is not offered to who is known to have one; a tap outside closes it, as in What's new.
- L3 (2026-12-27): Native review of f73caf7: approved; both lenses gave the same real flaw as an advisory. Independent verify of f73caf7: not fit, for that one and another. The rest held: 1,150 random sequences through the App, 38 dialog openings on 18 screens identical to production, and 30 of 37 mutations caught by the unit tests, with tests added for the two real gaps. Fixed, each with a test that failed first:
  - Opened from Profile before the account's date came, What's new opened over it (edddb77).
  - The date coming while signing out put it over "Unsent changes", and one Escape closed both.
  - A double tap on Next in the third step pressed "Ir a la app" and lost the offer of a first routine: the shield of the weight step's sheet, now shared, takes that tap.
  - The privacy text said the account's date is not stored, already in production, but Firebase keeps it in the session on the device: it now says that it comes with the sign-in and is stored nowhere else.
  - Accepted, low: with a stalled connection the date can arrive while a new user types, and the tour takes the focus, as What's new does; two tabs open at once both show it.
- L4 (2026-12-27): On d329456: unit 3527/3527, e2e 116/116, emulator 102/102. hosting:pruebas serves it (index-As4nz4A2.js, 111 files identical to the build made from that commit). Brave at 320x640 and 390x844 on a temporary profile the user signed in, deleted afterwards, against the real Firebase: 7 of 7, writing nothing to the account. An account from before never sees the tour by itself; from Profile the four steps fit, go back and forth, and offer no first routine to who has some; the session on the device does hold the account's date, as the privacy text now says. Not proven: a brand new real Google account (the emulator covers it), a phone, Safari.
- L5 (2026-12-27): The user, trying pruebas on a phone: "noto algo en el celular, cuando inicias sesion aparecen las novedades nuevas al usuario pero estos si son muchos no existe un scroll para verlas a todos, es mas si tratas de hacer scrill lo hace la web de fondo pero no las novedades". In production too. Fixed here, in the dialog all share:
  - The list of entries shrank to fit and hid what did not: 433 px at 390x664. And `max-height: 100%` was no limit, as its row grows with the dialog: a long help and the delete warning went off a small screen.
  - Now every dialog is at most as tall as the screen and scrolls inside, nothing in it shrinks, the page behind stays still under a finger, and one that is read opens at its start, though the focus is on its last button.
  - The e2e test did not see it because it scrolled by code. e2e/dialog-scroll.spec.ts drags a finger: 4 of 4 failed on the previous code, on the cut entries, the page moving behind and the dialog off screen, and pass now.
- L6 (2026-12-27): The user merged #58 (771d481) after green CI. hosting:live serves index-BWL0nwi5.js, its 111 files identical to the build of main and to what pruebas served, and loads at 390x844 without errors. The user could not see What's new again on the phone, having seen every entry: still to be confirmed there.
- L7 (2026-12-27): The user, asked to scroll a long dialog on the real phone (Perfil → Cómo usar → Progreso y récords): "se desplaza bien".
