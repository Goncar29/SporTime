# Sportime roadmap

This file is the shared roadmap, so both PCs see it. Engram memory is per PC and Engram Cloud is not enabled. Each feature has its own document in `odd/tasks/<feature>.md`.

## Done

| #   | Feature                                          | Document                                | PR       |
| --- | ------------------------------------------------ | --------------------------------------- | -------- |
| 1   | Personal records                                 | personal-records.md                     | #34      |
| 2   | Training calendar                                | training-calendar.md                    | #35      |
| 3   | Data export (CSV/JSON)                           | data-export.md                          | #36      |
| 4   | Plate calculator and its follow-ups              | plate-calculator.md, plate-followups.md | #37, #38 |
| 5   | Body log                                         | body-log.md                             | #39      |
| 6   | Session detail and editing past routine sessions | history-session-edit.md                 | #40      |
| 7   | Supersets and circuits                           | routine-groups.md                       | #47      |
| 8   | Audio over background music                      | audio-over-music.md                     | #41–#46  |
| 9   | Muscle map in the session detail (T1–T3)         | muscle-map.md                           | #48      |

## Next, in the agreed order (2026-12-22)

1. **Feature help** (feature-help.md, in progress): What's new after updates, a "?" on each main screen, one-time tips, and a "Cómo usar" guide in Profile covering all 14 topics of the app.
2. **Muscle corrections** (muscle-map.md):
   - T4a: the correction sheet, Firestore rules and the per-session review list.
   - T4b: the muscles line in the routine editor and "Mis ejercicios" in Profile.
3. **Suggest the next weight**: when the top of the rep range was reached, propose raising the weight. Training already prefills the last session's sets.
4. **e1RM and volume over time** per exercise. Progress shows only the heaviest set today.
5. **Welcome tour** for new users, reusing the guide's texts.
6. **Weekly volume per muscle**: the muscle map over a week.
7. **Lock-screen timer** (Media Session API).
8. **In-app feedback, last.** The app is free for now, so it would be a free `mailto:` link that opens the user's email with the device details filled in, with no Firebase cost. Storing feedback in Firestore fits the free plan. Automatic notifications need Cloud Functions, which means the paid Blaze plan.

## Housekeeping

- history-session-edit.md: T2 and T2b are done but still unchecked.
- The SessionDetail "stops adding exercises at 150" test times out at 5 s on slow machines.
- Old branches are kept until the user decides about them. Never delete branches unasked.
