Objective: from the Profile, share SporTime's web address and my own contact as QR codes; scanning my contact QR adds me as a SporTime contact.
Branch: feat/qr-share, from main at bb9e81d. Test runner: `npx pnpm@10 run test` locally (agent shell), CI runs check, rules and end-to-end.
Privacy note: the contact QR carries my email in plain text, the same identifier the existing add-by-email flow already uses.

## Specs

- S1. Request: "me gustaria agregar una opcion dentro del perfil para compartir mediante codigo QR la web de sportime, su algun usuario quisiera usarla es mas facil de compartir"
- S2. Request: "y a su vez otra opcion de compartir mi contacto para compartirlo mas rapido y que el otro usuario al leerlo le quede de contacto"
- S3. Where the contact lands: "En SporTime (recomendado)" - "El QR es un link a la app con mi email. Quien lo escanea me agrega como contacto de SporTime y ya me puede mandar rutinas. Usa las mismas reglas que existen hoy."
- S4. How it is scanned: "Cámara del celular (recomendado)" - "Se escanea con la cámara normal del teléfono, que abre el link en SporTime. No hay que pedir permiso de cámara ni sumar un lector a la app, y funciona igual en iPhone y Android."
- S5. On opening the link: "Confirmar antes de agregar (recom.)" - "Le muestra mi nombre y foto con el botón \"Agregar contacto\". Si no tiene sesión, primero inicia sesión con Google y después ve la confirmación. Evita agregar a alguien por error."
- S6. When I am not findable by email: "Ofrecer activarlo (recomendado)" - "Antes de mostrar el QR, la app explica que hace falta y ofrece activarlo con un botón. Sin eso, quien escanee vería \"no está en el directorio\"."

## Tasks

- [x] T1 (S1, S4) QR rendering (dependency) and a Profile option "Share SporTime" showing a QR of the app's address with the address as text. Route: inline. Risk: item 5 (new runtime dependency).
- [x] T2 (S2, S3, S6) Profile option "My contact QR": a QR of `<origin>/?add=<email>`; when not findable by email, explain and offer to turn it on instead of the QR. Route: inline.
- [ ] T3 (S3, S5) Opening an add link: keep the pending add through sign-in (including the redirect), clean it from the address, show the person's name and photo with "Add contact", add through the existing contact store and its errors. Route: inline.
- [ ] T4 (S1-S6) Docs (README, privacy text if it lists what is shared) and the end-to-end checks.

## Log

- L1 (2026-12-01): "me gustaria agregar una opcion dentro del perfil para compartir mediante codigo QR la web de sportime, su algun usuario quisiera usarla es mas facil de compartir y a su vez otra opcion de compartir mi contacto para compartirlo mas rapido y que el otro usuario al leerlo le quede de contacto"
- L2 (2026-12-01): Answers: contact lands "En SporTime (recomendado)"; scanned with "Cámara del celular (recomendado)"; "Confirmar antes de agregar (recom.)"; when not findable "Ofrecer activarlo (recomendado)".
- L3 (2026-12-01): Context from exploration: contacts are added only by exact email through `directory/{email}` (opt-in, `get` only, never `list`); contacts are one-way, with no notice to the person added; no URL handling, QR library or camera code exists. CSP `img-src` has no `data:`, so the QR is drawn as inline SVG.
- L4 (2026-12-01): T1 and T2 code done, uncommitted. Dependency `qrcode-generator` ^2.0.4 (MIT, typed, no deps) added with `npx pnpm@11.5.3 add ... --store-dir C:\Users\carlo\AppData\Local\pnpm\store\v11` (the lockfile's pnpm). `src/share/`: `domain/qrMatrix.ts`, `domain/appAddress.ts` (`location.origin + "/"`, so previews share their own address), `domain/contactLink.ts` (`<origin>/?add=<encoded email>`), `ui/QrCode.tsx` (inline SVG, quiet zone 4, black on white), `ui/ShareAppScreen.tsx`, `ui/ShareContactScreen.tsx` (QR only while listed; otherwise explanation + "Let people find me" calling `listing.list()`). Profile items "My contact QR" (only with contacts, directory and email) and "Share SporTime"; App screens `shareApp`, `shareContact` under the Profile tab; `ownEmail` passed from SignedInApp. RED observed for both; App, share, i18n, account tests green (308 in App+share), `tsc` clean.
- L5 (2026-12-01): T3 in progress. Done: `ContactStore.find(email)` (port, Firestore and fake stores, reusing `findContact`), `share/application/ports.ts` `PendingAdd {read, clear}`, `share/domain/addLink.ts` `readAddLink`, `share/infrastructure/pendingAdd.ts` (`capturePendingAdd` keeps the email in sessionStorage `sportime.pendingAdd` and cleans the address with replaceState; `sessionPendingAdd`), `share/ui/AddContactScreen.tsx` draft. RED observed for all T3 tests (stores' find, addLink, pendingAdd, App "adding from a contact QR"). Remaining: wiring and green.
