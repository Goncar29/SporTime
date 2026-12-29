# Sportime

<p align="center">
  <img src="public/icon-192.png" alt="The Sportime logo, an S inside a stopwatch" width="128" height="128" />
</p>

A workout app for the gym that you can install on your phone. Time any workout, train your routines set by set and see your progress. It works with no connection, in English and Spanish, and you sign in with Google to have your data on any device.

**Live app:** [sportime-4dc6e.web.app](https://sportime-4dc6e.web.app)

## What it does

| Area          | What you get                                                                                                                                      |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Timers**    | Stopwatch, For Time, AMRAP, EMOM, Tabata and intervals, with tones, vibration and voice. Gym mode shows a big, locked countdown on a dark screen. |
| **Routines**  | Up to 10 stages of exercises with sets, rests, weights and links; supersets and circuits; copies sent to your contacts.                           |
| **Training**  | Log each set as you do it, with its rest timed, your record to beat and a suggestion for your next weight.                                        |
| **Progress**  | History, training calendar, weekly streak, personal records, charts per exercise and a body map of the muscles you worked.                        |
| **Your body** | Weight and measurements over time, and a calculator for the plates on each side of the bar.                                                       |
| **Your data** | Export to CSV or JSON, or delete your account and its data. No analytics and no advertising.                                                      |

A timer or a training in progress comes back if the phone closes the app, and what you save offline is sent when the connection returns. The app explains each feature itself, with a "?" beside it, and has a button to send feedback by email.

Every feature in detail: [docs/features.md](docs/features.md). What was built and what comes next: [odd/roadmap.md](odd/roadmap.md).

## How it is built

- **React 19 + TypeScript** for the interface, styled with CSS modules and the Barlow Condensed typeface.
- **[Vite+](https://viteplus.dev)** (`vp`) as the toolchain: dev server, build, tests, lint and formatting.
- **Firebase**: Google sign-in with Authentication, data in Cloud Firestore (with its offline cache), and the site served by Firebase Hosting.
- **vite-plugin-pwa / Workbox** for the service worker that precaches the app and handles updates.

### Architecture

```mermaid
flowchart TB
    user(["Person training"])

    subgraph app["The app"]
        direction LR
        train["Train"] ~~~ progress["Follow your<br/>progress"] ~~~ people["Share"] ~~~ account["Account<br/>and help"]
    end

    subgraph device["On the device"]
        direction LR
        cues["Sound, voice<br/>and screen on"] ~~~ local[("Settings and<br/>unsent changes")] ~~~ worker["Service worker:<br/>opens offline"]
    end

    subgraph firebase["Firebase"]
        direction LR
        auth["Google<br/>sign-in"] ~~~ rules{{"Security<br/>rules"}} --> db[("Firestore")] ~~~ hosting["Hosting"]
    end

    user --> app
    app -- "saves here first" --> device
    device -- "sends when there is a connection" --> firebase

    classDef green fill:#dcfce7,stroke:#15803d,color:#14532d
    classDef amber fill:#fef3c7,stroke:#b45309,color:#78350f
    classDef violet fill:#ede9fe,stroke:#6d28d9,color:#4c1d95
    class train,progress,people,account green
    class cues,local,worker amber
    class auth,rules,db,hosting violet
    style app fill:transparent,stroke:#15803d
    style device fill:transparent,stroke:#b45309
    style firebase fill:transparent,stroke:#6d28d9
```

The parts of each layer, the inside of a feature and the path of a session saved offline: [docs/architecture.md](docs/architecture.md).

The code follows a **hexagonal architecture** (ports and adapters), organised by feature so the folder names say what the app does:

```
src/
├── timer/      Workout modes, timelines, cues and the running timer
├── workouts/   Saved workouts
├── training/   Training a routine: sets, rest and the training in progress
├── history/    Finished workout log, calendar, records, progress and muscle map
├── body/       Body weight and measurements
├── plates/     The plate calculator
├── routines/   Training routines split into stages
├── directory/  The opt-in find-by-email directory
├── contacts/   Contacts added by email
├── sharing/    Sending copies of routines to contacts
├── share/      QR codes for the app and for your contact
├── auth/       Google sign-in and the cached session
├── account/    Profile, privacy and account deletion
├── settings/   Sound and voice settings
├── help/       Guides, tips, What's new and the welcome tour
├── feedback/   Writing to us by email, with the device's details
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

Firestore's security rules, in `firestore/firestore.rules`, let each account reach only its own data, apart from what people choose to share, and check the shape of every document: [docs/firestore-rules.md](docs/firestore-rules.md).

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

The emulator scripts need the Firebase CLI's emulators, which require Java 25 (the version CI uses).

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

- **Rules go first.** Older rules refuse what a newer app writes.
- **Commit before building.** The build writes the date and short id of the current commit into the app, which feedback emails carry to tell which version someone uses.
- **Skip deploys of documents or tests alone.** With a new commit id the files change, so users would download an update with nothing new.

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

## Backups

What protects the data and how to recover it: [docs/backups.md](docs/backups.md).

## Capacity and plans

How many daily users fit on Firebase's free Spark plan, its limits, and what to check before
moving to the paid Blaze plan: [docs/capacity-and-plans.md](docs/capacity-and-plans.md).

---

<p align="center">
  <img src="https://raw.githubusercontent.com/Gentleman-Programming/gentle-ai/main/docs/assets/brand/built-with-gentle-ai.png" alt="Built with Gentle AI" />
</p>
