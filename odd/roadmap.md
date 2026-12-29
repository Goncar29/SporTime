# Sportime roadmap

This file is the shared roadmap, so both PCs see it. Engram memory is per PC and Engram Cloud is not enabled. Each feature has its own document in `odd/tasks/<feature>.md`.

## Done

| #   | Feature                                          | Document                                                   | PR       |
| --- | ------------------------------------------------ | ---------------------------------------------------------- | -------- |
| 1   | Personal records                                 | personal-records.md                                        | #34      |
| 2   | Training calendar                                | training-calendar.md                                       | #35      |
| 3   | Data export (CSV/JSON)                           | data-export.md                                             | #36      |
| 4   | Plate calculator and its follow-ups              | plate-calculator.md, plate-followups.md                    | #37, #38 |
| 5   | Body log                                         | body-log.md                                                | #39      |
| 6   | Session detail and editing past routine sessions | history-session-edit.md                                    | #40      |
| 7   | Supersets and circuits                           | routine-groups.md                                          | #47      |
| 8   | Audio over background music                      | audio-over-music.md                                        | #41–#46  |
| 9   | Muscle map in the session detail (T1–T3)         | muscle-map.md                                              | #48      |
| 10  | Help for every feature and What's new            | feature-help.md                                            | #49      |
| 11  | Muscle corrections (T4a) and My exercises (T4b)  | muscle-map.md                                              | #50, #54 |
| 12  | No silent data loss: changes, removals and edits | silent-data-loss.md, durable-removals.md, durable-edits.md | #51–#53  |
| 13  | Suggest the next weight                          | next-weight.md                                             | #56      |
| 14  | Estimated 1RM and volume over time               | progress-over-time.md                                      | #57      |
| 15  | Welcome tour for new accounts                    | welcome-tour.md                                            | #58      |
| 16  | Weekly volume per muscle                         | weekly-muscles.md                                          | #59      |
| 17  | Gym mode, and a timer the phone closed           | gym-mode.md                                                | #60      |
| 18  | Feedback by email                                | feedback.md                                                | #61      |

## Next, in the agreed order (2026-12-22)

Everything agreed on that date is done. What comes next is to be agreed with the user.

Feedback goes by email, at no cost. Storing it in Firestore would fit the free plan; automatic notifications need Cloud Functions, which means the paid Blaze plan.

An optional lock-screen card (Media Session API), for those who train without music, was left for later: it stops the music.

## Housekeeping

- muscle-corrections.spec.ts:115 (emulator) fails now and then: it reloads offline without waiting for the service worker.
- history-session-edit.md: T2 and T2b are done but still unchecked.
- The SessionDetail "stops adding exercises at 150" test times out at 5 s on slow machines.
- Old branches are kept until the user decides about them. Never delete branches unasked.
