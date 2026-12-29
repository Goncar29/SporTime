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

- [ ] T1 (S1-S5, D1-D6) The button, the dialog, the version, help, What's new, privacy, README, e2e. Route: inline, test-first. Commit:
- [ ] T2 (S6) Pruebas, evidence at phone size, PR. Route: parent. Evidence:

## Log

- L1 (2026-12-28): The user: "continuamos". Asked, they answered the questions quoted in S2-S5.
