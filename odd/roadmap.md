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
| 19  | Security headers and dependencies                | security-upkeep.md                                         | #65, #66 |
| 20  | Our own daily encrypted backups                  | backups.md                                                 | #67      |

## Next, in the agreed order (2026-12-22)

Everything agreed on that date is done. What comes next is to be agreed with the user.

Feedback goes by email, at no cost. Storing it in Firestore would fit the free plan; automatic notifications need Cloud Functions, which means the paid Blaze plan.

An optional lock-screen card (Media Session API), for those who train without music, was left for later: it stops the music.

## Housekeeping

- Never delete branches unasked. feat/routine-groups and feat/history-session-edit came from the other PC and stay, as the user asked on 2026-12-29.
- Dependabot tells of advisories on GitHub and proposes their fixes since 2026-12-29.
- public/security.txt expires on 2027-12-29: renew its date before then, or a unit test fails that day.
- Every week, `bash scripts/backup/check.sh`: a schedule that stops tells nobody, and the copies expire after 28 days.
