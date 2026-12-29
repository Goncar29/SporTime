# Backups, alerts and old branches

Objective: be able to recover data lost by mistake, and hear of security advisories without looking for them.
Branch: feat/backups, from main at c317032. Asked by the user, not in a roadmap.

## Specs

- S1. "bien hagamos las copias de seguridad, los avisos automaticos que mencionas y borremos las ramas viejas pero solo en las que creamos nosotros, las que venian trabajando en otra pc las dekamos intactas"
- S2. The user's choices: "Oficiales de Google (plan Blaze)": "Vos activás el plan con tu tarjeta; yo configuro lo demás y los avisos te los indico"; and "4 semanas": "da tiempo a notar un error sin guardar de más los datos de quien se fue".

## Decisions (agent-owned)

- D1. The privacy text tells of the backups, and that a deleted account's data stays in them until they expire. It is published right before they are turned on.
- D2. The database has delete protection, free on any plan.

## Tasks

- [x] T1 (S1) GitHub's alerts and fixes for advisories; old branches. Route: inline. Evidence: L1
- [x] T2 (S2, D1, D2) Privacy text, docs/backups.md. Route: inline, test-first (1 RED). Commit: the one that adds docs/backups.md
- [ ] T3 (S2) Blaze by the user, the schedule, and a backup restored once to prove it. Route: parent and user. Evidence:

## Log

- L1 (2026-12-29): Dependabot alerts and security updates on; it lists the same 3 moderate advisories as the audit. 21 merged branches of this PC deleted here, 19 of them on GitHub too. Kept: feat/routine-groups, which came here from GitHub, and feat/history-session-edit, only there.
- L2 (2026-12-29): Delete protection on. Firestore's backups need Blaze, cost nothing worth noting at this size, and go to a new database when restored. Google's spend caps do not cover Firestore.
- L3 (2026-12-29): The user, asked whether to add App Check before Blaze or go with a budget alert alone: "hazlo". Checked before writing any code: with App Check enforced, Firestore drops for good what was queued offline if there is no valid token on reconnecting (firebase-js-sdk#10777, reproduced there in a browser with the persistent cache, open and with no answer; the SDK in use, 13.5.1, has only the fix for streams already open). Installed versions without App Check would never have a token. It would risk the very data the backups are for, so it was not built, and the user is asked again.
