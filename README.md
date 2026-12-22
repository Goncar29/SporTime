# Sportime

<p align="center">
  <img src="public/icon-192.png" alt="The Sportime logo, an S inside a stopwatch" width="128" height="128" />
</p>

A workout timer for the gym that you can install on your phone. It runs stopwatch, For Time, AMRAP, EMOM, Tabata and interval workouts, keeps timing with no network, and saves your workouts and history to your Google account.

**Live app:** [sportime-4dc6e.web.app](https://sportime-4dc6e.web.app)

## What it does

| Area               | Details                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| ------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Timers**         | Stopwatch, For Time, AMRAP, EMOM, Tabata and intervals, each with a get-ready countdown, rounds and named intervals.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| **Cues**           | Tones, vibration and optional spoken announcements: countdown, 10 seconds left, halfway and the interval's name, each switchable in Settings, with a short beep before the voice, a near-silent hold before each spoken 3-2-1 number so the music stays lowered on Android, and a volume control. The screen stays awake while a workout runs.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| **Saved workouts** | Save the settings on screen under a name, load them later, edit or delete them. Saved workouts and routines show the 20 newest; Show more brings 20 more (offline, those already on the device).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| **Routines**       | Plan your training in up to 10 stages, each with a name, notes and up to 15 exercises: reps or a range such as 8 - 10, rest, weight in kg or lb, notes and an https link, for example to a video. Links to the local network or an IP address are refused. The editor suggests exercise names you already used. A routine's view shows each stage as a table; an exercise's link is a small icon right after its name that opens it in a new tab. From the view you can train the routine, edit, duplicate, delete or share it; on a phone those four buttons sit two by two.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| **Training**       | Train a routine exercise by exercise: add each set as you do it (up to 20 per exercise), with its reps and weight. Marking a set done starts the exercise's rest with the timer's cues, ending in Rest over. Finish asks to confirm and saves the session to History. A training in progress is kept on this device: reopening the app offers to resume or discard it, and signing out or deleting the account erases it. While training, an exercise shows its record to beat (heaviest weight, best estimated 1RM, most reps without weight), and a set that beats one is celebrated as a new record.                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| **Plates**         | From Profile, Plate calculator (Calculadora de discos, after Export my data) shows which plates go on each side of the bar for a total weight, as a list per side ("Per side: 25 + 15") and a simple drawing of the loaded bar. It works in kg or lb, with a 20, 15 or 10 kg bar (45, 35 or 25 lb; 20 kg and 45 lb by default) and the standard plates (25 to 1.25 kg, 45 to 2.5 lb); you can unmark the plates you don't have, and that choice and the bar are saved on this device. Collars are not counted. A weight the plates cannot make exactly shows the nearest load below and above. While training, the Plates button next to a set's weight opens the calculator with that weight and unit, and Use fills the set's weight with the load you pick.                                                                                                                                                                                                                                                                                                                     |
| **My body**        | From Profile, My body (Mi cuerpo, after the plate calculator) logs your body weight and five measurements: waist, chest, hips, arm and thigh, each optional. Values are entered and shown in kg/cm or lb/in, a choice kept on this device, and stored exactly whatever the unit. One entry per day: today by default or any past day, and saving a day again replaces it. Entries can be edited or deleted. A chart shows one measure at a time over its real dates, for 30 days, 90 days or all. Entries are stored in your account, work offline and sync later, and are part of Export my data.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| **History**        | Every finished workout and routine training is recorded; you can review and delete entries. The weekly streak counts the weeks in a row (Monday to Sunday) with at least one session. History opens on its sessions; a Sessions/Calendar/Progress switch shows the calendar or the progress and the personal records instead. The calendar shows a month of trained days, with routines and timers marked apart; tapping a day lists its sessions below. Progress shows an exercise's heaviest set per routine session: from two sessions on, a chart with the first and last day below it and the last weight; with only one, its weight and day in words. The calendar and Progress are drawn from the last 100 sessions, which they say when there are more. Personal records lists each exercise's records from the same sessions.                                                                                                                                                                                                                                             |
| **Session detail** | Tapping a session in History's Sessions or Calendar opens it on its own screen: when it finished, how long it lasted and, for a routine, a table with one row per exercise and each set's reps and weight; a timer session shows its settings, read-only. A routine session can be edited to fix what was not logged: each set's reps, weight and unit, sets and exercises added or removed, exercise names, the date and time (never in the future) and the duration. Saving asks to confirm and marks the session Edited (Editada); records, progress, the calendar and the streak are recalculated from it, and the export includes when it was edited. Edits work offline and sync later. Timer sessions cannot be edited. Back returns to the view it was opened from. Below a routine's table, a front and back body map colors each muscle group by the sets that worked it (secondary muscles count half), guessed from the exercise names; tapping a muscle lists its exercises, sets and role, and a text list and the exercises with no muscles assigned are shown too. |
| **Export**         | From Profile, Export my data (Exportar mis datos, next to Privacy) downloads your whole history as a file: CSV for a spreadsheet, one row per set (date, type, name, exercise, set, reps, weight, unit and duration), or JSON with every detail. The CSV puts `,` between columns in both languages, which Google Sheets, Numbers and most apps split; in Excel you may need Data > From Text/CSV. Headers follow the app language, and in Spanish weights keep the decimal comma in quotes (`"62,5"`), in English a decimal point (62.5). It reads every session from the server, so it needs a connection; sessions this device has not sent yet are included. The JSON also has your body log; Download measurements (CSV) saves it apart, a row per day in your kg/cm or lb/in.                                                                                                                                                                                                                                                                                                |
| **Account**        | Sign in with Google: only your name, email and profile photo are used. You can delete your account and all its data from Profile. Signing out first sends your pending changes; if some cannot be sent, the app warns you and lets you stay or sign out anyway. It then erases the account's copy from this browser. Other open tabs wait meanwhile, and a change made in one of them is refused with a message instead of being lost silently.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| **Contacts**       | Opt in from Profile to be found by your exact email (only your Google name and photo show). Add up to 50 contacts by email, with their photo, and remove them.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| **Sharing**        | Send a copy of a routine to one or more contacts from its view, after confirming. It needs a connection: a copy is never queued, and each recipient's result is shown. Only contacts who still let people find them by email can receive one. A copy you receive is saved among your routines by itself, marked with the sender's name, email and Google photo (or the initial of their name). One the app cannot open is shown in Routines by its sender, to delete it or block them. Received routines you have not seen yet are marked New in the list and counted on Profile, on this device. From a received routine you can block its sender: they can no longer send you routines, and those you received stay; the blocked list, in Contacts, lets you unblock them.                                                                                                                                                                                                                                                                                                       |
| **QR codes**       | From Profile, Share SporTime shows a QR code of the app's address, with the address below it as a button that copies it, to paste it in a message. My contact QR shows a QR code with a link to the app carrying your email: someone scans it with their phone's normal camera (no reader inside the app), the link opens SporTime, asks them to sign in if needed, shows your name and photo, and adds you as a contact once they confirm with Add contact. It needs Let people find me by email: until it is on, the screen explains why and offers to turn it on. Your email below the code is a button that copies it the same way. The QR contains your email, so anyone who scans it sees it. Both screens load only when opened.                                                                                                                                                                                                                                                                                                                                            |
| **Offline**        | After the first visit, the app loads and times workouts with no connection. Saves made offline are queued and sent when the connection returns.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| **Installable**    | It is a PWA: the app offers installing on Android and shows the steps on iPhone. New versions apply on their own, but never in the middle of a workout.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| **Languages**      | English and Spanish, following the browser's language, with a switch in Profile.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |

## How it is built

- **React 19 + TypeScript** for the interface, styled with CSS modules and the Barlow Condensed typeface.
- **[Vite+](https://viteplus.dev)** (`vp`) as the toolchain: dev server, build, tests, lint and formatting.
- **Firebase**: Google sign-in with Authentication, data in Cloud Firestore (with its offline cache), and the site served by Firebase Hosting.
- **vite-plugin-pwa / Workbox** for the service worker that precaches the app and handles updates.

### Architecture

The code follows a **hexagonal architecture** (ports and adapters), organised by feature so the folder names say what the app does:

```
src/
├── timer/      Workout modes, timelines, cues and the running timer
├── workouts/   Saved workouts
├── training/   Training a routine: sets, rest and the training in progress
├── history/    Finished workout log, weekly streak and weight progress
├── routines/   Training routines split into stages
├── directory/  The opt-in find-by-email directory
├── contacts/   Contacts added by email
├── sharing/    Sending copies of routines to contacts
├── share/      QR codes for the app and for your contact
├── auth/       Google sign-in and the cached session
├── account/    Profile, privacy and account deletion
├── settings/   Sound and voice settings
├── install/    The install prompt
├── update/     Applying new versions of the app
├── i18n/       English and Spanish copy
├── shared/     Firebase set-up, the offline outbox, store failures
└── app/        The screens, tab bar and wiring
```

Each feature uses the layers it needs from these:

- **`domain/`**: pure rules with no framework or browser code, such as how a Tabata timeline is built.
- **`application/`**: use cases and the **ports** (interfaces) they need, such as `WorkoutLibrary` or `HistoryLog`.
- **`infrastructure/`**: **adapters** that implement those ports with Firestore, `localStorage`, Web Audio, speech synthesis or the Wake Lock API, plus in-memory fakes for tests.
- **`ui/`**: React components and hooks.

`src/main.tsx` is the only place that chooses the adapters. Development and end-to-end builds swap in fakes or the Firebase emulators at build time, so none of that code ships in production.

Firestore security rules live in `firestore/firestore.rules`. Each user can only read and write their own workouts, history, routines and contacts, and every document's shape is validated. History sessions never change, except that the owner may replace a routine session with its edited version, which must stay a routine session and carry a new `editedAt` (at or after `finishedAt`); timer sessions stay immutable. Editing sessions needs these rules deployed (`pnpm exec firebase deploy --only firestore:rules`, see Deploying below): with older rules every edit is refused. The one exception is the opt-in directory: a signed-in user can read a single entry (uid, Google name and photo) by its exact email, never list them, and only the owner of that verified email can write or remove it. Contacts keep a copy of that entry; deleting the account removes the user's contacts and their own directory entry. A user may also write a copy of a routine into a contact's inbox (`users/{recipient}/inbox/{copyId}`): only to someone in their contacts who can still be found by email (the directory entry under the email that contact holds still names the recipient, so turning the switch off or deleting the account stops new copies), with their Google name, photo and verified email taken from their sign-in, checked more strictly than one's own routines, and never changed once sent. The app checks a copy the same way before sending it, and sends it in a one-attempt transaction, so it is never queued offline nor resent after a lost answer. The recipient's app turns each copy into one of their routines under the copy's id (so receiving it twice writes one routine), keeping the sender's uid, name, email and Google photo (when there is one) as `receivedFrom` (the uid is the one the inbox rules bound to the copy's writer), which the routine rules check too. It writes the routine in one server transaction that creates it only if no routine with that id exists, so nothing is ever held on the device to be sent later: offline nothing is written, and an edit made on another device is never overwritten. It deletes the copy only once the server holds the routine. A copy it cannot open is shown to the user by its sender (to delete it or block them), or deleted when it names no sender. Deleting a received routine also deletes its copy if one is still in the inbox, in the same write, so it does not come back. Deleting the account also erases the inbox. Each user also keeps who they blocked (`users/{uid}/blocked/{sender uid}`: exactly the name and email shown when blocking, owner only, kept through the outbox like contacts); the inbox refuses every copy from a sender the recipient blocked, which the sender sees as an ordinary refusal, and the app deletes, instead of receiving, a copy such a sender left before the block. Deleting the account erases the blocked list too. Which received routines were already seen is kept in this browser only and erased on sign-out.

## Getting started

You need [Node.js 24](https://nodejs.org) (see `.nvmrc`) and the [Vite+ CLI](https://viteplus.dev/guide/).

```bash
vp install   # install dependencies
vp dev       # start the dev server
```

## Scripts

| Command                | What it does                                                           |
| ---------------------- | ---------------------------------------------------------------------- |
| `vp dev`               | Starts the dev server.                                                 |
| `vp run build`         | Type checks and builds for production into `dist/`.                    |
| `vp check`             | Formats, lints and type checks.                                        |
| `vp test`              | Runs the unit and component tests (Vitest + Testing Library).          |
| `vp run test:rules`    | Tests the Firestore rules against the emulator.                        |
| `vp run test:e2e`      | End-to-end tests in Chrome with fake sign-in and storage (Playwright). |
| `vp run test:emulator` | End-to-end tests against the Firebase Auth and Firestore emulators.    |

The emulator scripts need the Firebase CLI's emulators, which require Java 21 (the version CI uses).

GitHub Actions runs `vp check`, the unit tests, the build, the rules tests and both end-to-end
suites on every pull request and on each push to `main` ([.github/workflows/ci.yml](.github/workflows/ci.yml)).

## Deploying

Try every change on the test site first (see below), then deploy the live site from an up-to-date
`main`, once the pull request is merged:

```bash
git switch main && git pull
vp run build
pnpm exec firebase deploy --only firestore:rules   # rules first, when they change
pnpm exec firebase deploy --only hosting:live
```

### Trying a branch on a phone

The test site, [sportime-pruebas.web.app](https://sportime-pruebas.web.app), has a fixed address,
so Google sign-in was authorized for it once: no per-branch domains to add or remove. Each deploy
replaces what it served. Build on the branch to try and deploy only that site:

```bash
vp run build
pnpm exec firebase deploy --only hosting:pruebas
```

It uses the same Firebase project as the live site, so the same accounts and data: whatever is
done there is done for real. `firebase deploy --only hosting`, without a target, deploys to both.

To check which build a site serves, compare its `assets/index-*.js` with `dist/index.html` after a
local build of the same commit:

```bash
curl -s https://sportime-pruebas.web.app/ | grep -o 'assets/index-[^"]*\.js'
```

If it is the old one, the deploy did not land: a phone's cache is not the cause. If the site is
right but the phone still shows the previous version, reload or close and reopen the app.

## Capacity and plans

How many daily users fit on Firebase's free Spark plan, its limits, and what to check before
moving to the paid Blaze plan: [docs/capacity-and-plans.md](docs/capacity-and-plans.md).

---

<p align="center">
  <img src="https://raw.githubusercontent.com/Gentleman-Programming/gentle-ai/main/docs/assets/brand/built-with-gentle-ai.png" alt="Built with Gentle AI" />
</p>
