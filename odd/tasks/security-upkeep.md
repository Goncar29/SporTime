# Security upkeep: dependencies and headers

Objective: close what a security check of the live site and of the dependencies found, without changing what the app does.
Branches: chore/update-dependencies (T1), then feat/security-headers (T2), from main at ddd37d6. Not in a roadmap: asked by the user.

## Specs

- S1. The user, on 2026-12-29, sent a report of the live site: "use una web para ver si teniamos problemas de seguridad: https://web-check.xyz/check/sportime-4dc6e.web.app puedes chequearlo?"
- S2. Proposed and accepted ("haz las dos"): "Agregar `Permissions-Policy`, la cabecera de ventanas y `security.txt`. Es chico, y lo probaría en el sitio de pruebas."
- S3. Proposed and accepted ("haz las dos"): "Actualizar las dependencias con avisos y correr toda la suite."
- S4. "crees que deberiamos actualizar typescript a la ultima version? dice que mejora mucho a su nueva version como la velocidad, que dices?" Answered: the fast one is version 7, already in use (7.0.2, 2.5 s for the whole code); 7.1.2 goes with S3.

## Decisions (agent-owned)

- D1. Dependencies first by compatible updates; a major version only where it closes an advisory, one at a time. No version is forced on a package that does not ask for it, unless its own range allows it.
- D2. What is left open is listed with the reason, never silenced.

## Tasks

- [x] T1 (S3, S4, D1, D2) Update the dependencies; whole suite, build, pruebas. Route: inline. Commit: the one that holds L2
- [x] T2 (S2) Permissions-Policy, Cross-Origin-Opener-Policy, security.txt; tests, pruebas with a real Google sign-in. Route: inline, test-first. Commit: those of L3 and L6

## Log

- L1 (2026-12-29): Checked by the parent. The report's 2 issues, SPF and DMARC, belong to web.app, which is Google's. TLS A+, strict CSP, HSTS. `pnpm audit`: 52 (3 critical), 10 of them (1 critical) under `firebase`: @grpc/grpc-js and websocket-driver, server code for Node with no trace in the built files.
- L2 (2026-12-29): Advisories 52 -> 3 (3 critical, 36 high -> none). Compatible updates, vite-plus 1.12.0 (its 1.4.0 had a critical one), TypeScript 7.1.2, and one major, firebase-tools 16, which alone closed 23. It needs Java 25 for the emulators: CI and documents changed. AGENTS.md's block is written by vite-plus on install.
  - Left, all moderate and only in tools (D2): glob and minimatch under workbox-build (the build) and archiver (firebase-tools), whose own ranges ask for the old ones.
  - Unit 3779, rules 349, e2e 168, emulator 108. One rules test was cut at 5 s: with the old firebase-tools it takes the same 5.4 s, so the limit is now 20 s, as for the unit tests.
- L3 (2026-12-29): T2, test-first: 4 RED. security.txt goes in the site's root with a rewrite for its standard address, so as not to depend on how Hosting ignores names that start with a dot. The opener policy leaves pop-ups alone: "same-origin" would make the app take the Google sign-in's for closed.
  - Left out: Cross-Origin-Embedder-Policy, which would stop Google's profile photos, and Cross-Origin-Resource-Policy, which would stop the image of link previews.
  - On hosting:pruebas with Chrome: the wake lock is granted, camera, microphone, location, payment and USB are off, the Google pop-up opens and closing it brings the button back; no console messages, after taking out "bluetooth", which Chrome does not know.
- L4 (2026-12-29): The user, on hosting:pruebas with T1 and T2 together and their own Google account: "ya cerre sesion y abri nuevamente, no tuve problemas con eso".
  - The user: "si notas que pasan y antes fallaban recuerda que debes de tener evidencias". For the rules test given more time, the rule was broken in 3 ways, letting 192.168.x or .internal through or turned around: 4, 3 and 7 tests failed; intact, none. The headers were broken in 4 ways, all caught.
  - Native review of T2: approved, no findings. That of T1 cannot run: the lockfile exceeds its size limit.
- L5 (2026-12-29): Independent verify of T1 by gentle-ai-verify: no regression found; it could not install the old dependencies, so the parent ran what it left written, on 3892bf9 and ddd37d6, each with its own.
  - Both install from the lockfile and build; the same files by name, 1.73 and 1.74 MB; the browsers supported do not change (Chrome 111, Firefox 114, Safari 16.4). Every package comes from the registry with its hash; no new install script.
  - Update in Chrome with the emulators, SDK 13.1.0 to 13.5.1, 3 of 3, and back, 3 of 3: the session, a setting, the cached data and a change not sent yet survive, and it is sent once. Firestore's database stays at version 18. With a build broken on purpose to erase it, the test fails.
  - Fixed: scripts/capacity/README.md still named a Java 21 folder in its command.
  - L2 leaves out two paths: exegesis also uses glob 10, and filelist and readdir-glob use minimatch 5, which has no advisory in the audit.
- L6 (2026-12-29): Before merging T1, asked by the user "verifica si no hay que hacer pruebas adversariales", the parent ran two.
  - Supply chain: 1102 packages with a verified registry signature, none with other contents for the same version; of 387 new versions, 28 under 7 days old. fast-deep-equal 3.1.5, published in a new way after 6 years, was compared with 3.1.3: small fixes, built from its author's repository.
  - Two tabs on different versions, one of them training, both writing online and offline: 5 of 5 each way, everything stored once.
  - The user, on hosting:pruebas: "comprobe que el sonido y la foto de perfil sigue estando bien". PR #65 merged by the user as b6f514a, not deployed: it goes live with T2.
- L7 (2026-12-29): Independent verify of T2 by gentle-ai-verify: met, no blockers. 27 paths on both sites gain only the two headers; in Chrome and Firefox the pop-up's relation with the app holds with same-origin-allow-popups and is lost with same-origin; a tab left on the old version keeps working. Fixed: two wrong reasons in comments, and tests for the gaps it named. Not run: Safari and an installed app.
- L8 (2026-12-29): PR #66 merged by the user as c317032, and live the same day with T1: 116 files identical to the build, version "2026-12-29 (c317032)". On it, with Chrome: the wake lock granted, the Google pop-up opens, it reloads offline, no console messages.
