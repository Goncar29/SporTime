# In-app feedback

Objective: let anyone write to us from the app, with what is needed to find a problem, at no cost.
Branch: feat/feedback, from main at ac44baa (the version in production). Roadmap, "Next", item 1, the last one agreed.

## Specs

- S1. Roadmap, agreed with the user: "The app is free for now, so it would be a free `mailto:` link that opens the user's email with the device details filled in, with no Firebase cost."
- S2. The address (user's choice): "Usar mi correo personal": "Más simple, pero queda visible para todos y dentro del código público de la web." It is the one the Privacy screen already shows.
- S3. Where (user's choice): "En Ajustes y en la Ayuda": "quien busca ayuda y no la encuentra puede escribir desde ahí".
- S4. What is filled in (user's choice): "Versión, navegador, pantalla e idioma": "versión de la app, navegador y sistema, tamaño de pantalla, idioma y si está instalada. Nada de la cuenta ni de los entrenamientos." The question said: "El usuario los ve y puede borrarlos antes de enviar."
- S5. With no email app (user's choice): "La dirección y un botón para copiar": "una ventana breve con «Abrir correo», la dirección y «Copiar», que incluye los datos".
- S6. User, standing rule: "cuando veas que los test salen en verdes no confies, hay que tener evidencia de que todo salga correctamente".

## Decisions (agent-owned)

- D1. The Help is the "How to use" screen; the button goes after its topics, for who did not find theirs.
- D2. The version is the date and short id of the commit the build comes from, written by the build: package.json's never changes. Without git, "unknown".
- D3. The browser and system are the browser's own user agent, whole. Installed means the app is running as installed now.
- D4. The dialog shows exactly what Copy copies, the address and the details; the email carries the same details.
- D5. Feedback is a help topic, with its What's new entry, as every feature.
- D6. The privacy text tells what the email carries, and that deleting the account does not delete it.

## Tasks

- [x] T1 (S1-S5, D1-D6) The button, the dialog, the version, help, What's new, privacy, README, e2e. Route: inline, with the tests. Commit: the one that holds the button and its follow-up, with L2
- [x] T2 (S6) Pruebas, evidence at phone size, PR. Route: parent. Evidence: L3, L4

## Log

- L1 (2026-12-28): The user: "continuamos". Asked, they answered the questions quoted in S2-S5.
- L2 (2026-12-28): T1 inline by the parent. The tests were written with the code, so no RED was seen for them; 15 rules broken on purpose prove them, all caught.
  - Unit 3779/3779. The first e2e run had 2 failures, in a11y and soundSettings: looking for "Back" also found "Send feedback"; those two selectors are exact now.
  - After that, e2e 168/168.
  - Seen at 320x568, 390x844 and 844x390: the address broke in two at 320 px beside Copy, which now goes under it.
  - Native review (risk, reliability): approved, one suggestion, the README's count of topics, fixed.
- L3 (2026-12-28): Independent verify by gentle-ai-verify on f83a2f9, for the build that now runs git: it builds in a shallow clone, and says "unknown" with no .git, no git, no commits or a folder of another owner; the same commit gives the same files. The installed check equals the base in 4992 comparisons. PR #61.
  - Fixed: with log.showSignature set and a signed commit, as GitHub's merges are, gpg's words went into the version (D2). Also a help sentence that could be read as deleting the workouts.
  - Accepted: a copy without .git inside another repository takes that one's commit; and every commit changes the build, so a deploy of documents alone reaches the users as an update, and pruebas no longer serves the same bundle as production: each is compared with its own build.
- L4 (2026-12-28): The user, on the phone with hosting:pruebas: "ya lo probe enviando un correo y funciona, abre mi app de correo para enviar con los datos". CI green on 46689a3, emulator and rules included. PR #61 merged by the user as bba9301, and live the same day: 115 files identical to the build (index-Dn8NXmq8.js, version "2026-12-28 (bba9301)").
