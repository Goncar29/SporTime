# Backups, alerts and old branches

Objective: be able to recover data lost by mistake, and hear of security advisories without looking for them.
Branch: feat/backups, from main at c317032. Asked by the user, not in a roadmap.

## Specs

- S1. "bien hagamos las copias de seguridad, los avisos automaticos que mencionas y borremos las ramas viejas pero solo en las que creamos nosotros, las que venian trabajando en otra pc las dekamos intactas"
- S2. The user's first choice, "Oficiales de Google (plan Blaze)", was replaced by S4. What stays of it: "4 semanas": "da tiempo a notar un error sin guardar de más los datos de quien se fue".
- S3. App Check is not enforced (L3).
- S4. The user's choice, after L3: "Copia propia, cifrada y gratis en GitHub": "Sin tarjeta ni riesgo de factura. Más trabajo mío y una clave que tenés que cuidar vos." As it was explained: "La segunda guardaría las copias cifradas en un repositorio privado tuyo", automatic "aunque tu PC esté apagada", with "una llave de solo lectura".
- S5. Told to the user without objection: "GitHub pide a Google un permiso temporal y de solo lectura en cada copia"; "GitHub solo tiene el candado. La llave que abre las copias la tenés solo vos"; "Vencen solas a las 4 semanas"; "Un tope de lecturas, para que la copia nunca agote la cuota gratis y frene la app".

## Decisions (agent-owned)

- D1. The privacy text tells that an encrypted copy of everything is made every day and kept for 4 weeks on GitHub, only to recover data lost by mistake, and that a deleted account's data stays in the copies until they expire. It is published right before they are turned on.
- D2. The database has delete protection, free on any plan.
- D3. The code is in this public repository, `scripts/backup/`, with its tests. The private repository, `sportime-backups`, has only the workflow, which runs it at a pinned commit, never at a branch.
- D4. No npm package handles the data: Node 24 alone runs the TypeScript, over Firestore's REST API, and `age` (its author's build, checked by its sum) encrypts. The plain text goes from memory to `age` by a pipe, never to a file, a log or an error message.
- D5. Reads: one query of every document of every collection, by pages, all at one read time, so the copy is of one moment and a new collection is never left out. The values are kept as REST gives them, so nothing is lost in a conversion.
- D6. First it counts. Over 15,000 documents it fails and copies nothing, as the free quota is 50,000 reads a day for everyone. It also fails with none. A failure turns the workflow red, and GitHub writes to the owner.
- D7. Access by Workload Identity Federation, limited to that repository's main branch, with `roles/datastore.viewer` alone: no key exists. The set-up is one script the owner runs in Cloud Shell.
- D8. The encrypted file is an artifact with `retention-days: 28`: a commit would keep it for ever. Beside it, only counts by collection: no ids, no emails.
- D9. Recovering: a script compares a copy with the database for the paths it is told, says what is missing or different, and writes nothing unless asked. Asked, it only creates what is missing, never replaces; replacing needs a flag of its own. Told no path it refuses, so a deleted account never comes back by accident. It reads the decrypted copy from its standard input.

## Tasks

- [x] T1 (S1) GitHub's alerts and fixes for advisories; old branches. Route: inline. Evidence: L1
- [x] T2 (S4, S5, D3-D6, D9) scripts/backup: copy and recover, tested against the emulator. Route: worker, test-first. Commit: the one that adds copy.ts
- [x] T3 (S2, S4, D1, D7, D8) Privacy text, docs/backups.md, the set-up script and the workflow for the private repository. Route: the same worker. Commit: the one that adds setup.sh
- [x] T4 Independent verify; the key and Cloud Shell by the user; the private repository; publish; a first copy, and one recovered to prove it. Route: parent and user. Evidence: L7-L10

## Log

- L1 (2026-12-29): Dependabot alerts and security updates on; it lists the same 3 moderate advisories as the audit. 21 merged branches of this PC deleted here, 19 of them on GitHub too. Kept: feat/routine-groups, which came here from GitHub, and feat/history-session-edit, only there.
- L2 (2026-12-29): Delete protection on. Firestore's backups need Blaze, cost nothing worth noting at this size, and go to a new database when restored. Google's spend caps do not cover Firestore.
- L3 (2026-12-29): The user, asked whether to add App Check before Blaze or go with a budget alert alone: "hazlo". Checked before writing any code: with App Check enforced, Firestore drops for good what was queued offline if there is no valid token on reconnecting (firebase-js-sdk#10777, reproduced there in a browser with the persistent cache, open and with no answer; the SDK in use, 13.5.1, has only the fix for streams already open). Installed versions without App Check would never have a token. It would risk the very data the backups are for, so it was not built, and the user is asked again.
- L4 (2026-12-29): Asked again without App Check, the user chose S4.
- L5 (2026-12-29): T2 and T3 by gentle-ai-worker; its code read by the parent. A query with allDescendants and no collection gives every collection, also under missing parents, and honours the read time. Added by it: a whole collection can be compared but not written, as it would bring back deleted accounts.
  - 52 rules broken on purpose, all caught in the end, five after a stronger test. vp check clean; rules suite 396/396, texts 219/219; setup.sh against a fake gcloud, the workflow's steps against a fake age.
- L6 (2026-12-29): By the parent, with the real age 1.4.0 and Node 24.24.0 against the emulator: copy, encrypt, delete, compare, create. What was recovered is identical, a newer change and another account are untouched, nothing readable in the file nor names in the log. Another key and a cut file: exit 1, nothing written.
  - Not proven yet: against Google, setup.sh, the read-only role, the owner's token, and the workflow on GitHub. T4 does.
- L7 (2026-12-29): Native reviews of both commits approved, with suggestions. Independent verify by gentle-ai-verify: not to be turned on yet. The recovery never overwrote, deleted or created what was not asked, no incomplete copy passed, nothing leaked; but the guide destroyed the old key when changing it and left the new one in this repository's folder, a mistyped path passed for recovered, and the read limit is by run and not by day.
- L8 (2026-12-29): All of it fixed by the same worker, test-first: newKey.sh, a guard on runs by hand, weekly checks, what was written told truly, setup.sh telling "not there" from a failure. 58 breakages, all caught in the end. Rules suite 439/439.
  - By the parent with the real age: newKey.sh with a good, a mismatched and a wrong passphrase, and twice: it leaves nothing on failure and never touches the old key. It showed what stand-ins could not: age makes since 1.4 a kind of key that the 1.1.1 of GitHub's machine does not know. The workflow now brings 1.4.0, checked by its sum, and the smallest file accepted went from 1,000 to 4,000 bytes, as nothing encrypted with that key takes 1,659. Both kinds of key closed and opened a copy.
- L9 (2026-12-29): Verified again by gentle-ai-verify: "fit to be turned on", once the ids of the four actions are checked, which the parent had done with gh api: they are the versions named. Fixed after it, by the parent: "Re-run" escaped the guard on runs by hand; the recovery of a whole database failed when nobody was in the search by email, and compared the wrong thing at its end; a wait when Google is slow to show the new group. 6 breakages, all caught.
- L10 (2026-12-30): Live. PR #67 merged by the user as adb5909 and deployed first, 116 files identical, with the privacy text. Then the user made the key (age 1.2.1), kept a second one on a USB stick, and ran setup.sh in Cloud Shell, which had to wait once for the new account to be known. The private repository runs the workflow at adb5909.
  - First run by hand: green, 41 documents, 28.4 KB, expires in 28 days; nothing readable in the file, no token nor email in the log. That proves the count, the query of everything, the access without a key and the read-only role against Google.
  - Recovery on the live database, with a saved workout made for it: in the second copy (42 documents), deleted in the app and put back by the user, with their own key and token: "salio bien".
  - Seen with the user: their terminal is zsh, and their home folder was an empty git repository; the guide tells both now.
  - Not seen yet: the first run by schedule, and a copy expiring.
- L11 (2026-12-30): The user, offered one command for the weekly check: "si hazlo sera mas rapido". scripts/backup/check.sh, test-first (15 RED): it needs neither the uid nor Google's access, only the passphrase. 13 breakages; two were missed and have tests now. Run with --quick against the real repository: all is well, in 6 s.
