# Capacity and plans

How many daily users SporTime can serve on Firebase's free **Spark** plan, what the free plan
cannot do, and what to check before moving to the paid **Blaze** plan.

> Status: estimates from 2026-11-30. The read counts were measured against the emulator
> (`scripts/capacity/`, task T32); the usage per person is an assumption. Firebase quotas and
> prices change: confirm them on Firebase's pricing page before deciding.

## Summary

- **Reads are the only Spark quota at risk.** Writes, deletes and hosting stay far below their
  limits for normal use.
- With mixed, everyday use the app serves about **150 to 250 people a day** on Spark.
- For the original target of **50 people**, reads use about 20% (typical users) to 54% (heavy
  users on two devices) of the daily quota.
- The free plan has no backups of Google's, so the project makes its own: an encrypted copy every
  day ([backups.md](backups.md)).

## Spark daily limits that matter

| Resource                   | Daily limit | Risk for SporTime                                                |
| -------------------------- | ----------- | ---------------------------------------------------------------- |
| Firestore document reads   | 50,000      | **The first limit reached.**                                     |
| Firestore document writes  | 20,000      | Low: about 10 per user per day.                                  |
| Firestore document deletes | 20,000      | Low: about 3 per user per day.                                   |
| Hosting transfer           | 360 MB      | Only on a deploy day with more than about 700 users (see below). |
| Firestore open connections | —           | Not a concern: Firestore has no low connection cap on Spark.     |

When a Firestore quota runs out, Firestore refuses operations until the daily reset (midnight,
Pacific time). The app keeps showing what each device has cached but stops syncing.

## What one person reads

- **Cold open:** the 20 newest workouts and routines (plus one extra each, to know whether more
  remain), all contacts (at most 50), blocked senders and received copies. Since T38 this is
  capped at about **100 reads per open**, however much the person has saved.
- **Reopen within 30 minutes:** billed only for what changed.
- **History screen:** up to 100 reads. Routine sessions share these 100 entries with timer sessions, so the streak, "Last time" and the progress chart add no reads. Only when all 100 entries are loaded and the weekly streak reaches back to the oldest of them does History count earlier weeks with count queries: about 1 read per week counted plus 1 for the week that ends it, at most 261 per opening.
- **Show more:** re-reads what is shown plus the next 20 (41 reads the first time, 61 the second).
- **Actions** (save, edit, share, receive): about 10 reads a day.

- **The daily backup**, once for everyone: one read per document in the database. It copies nothing
  over 15,000 documents, so it takes at most about 16,500 reads, a third of the daily quota. Every
  run by hand costs the same again ([backups.md](backups.md#what-it-costs)).

## Daily capacity estimate

"Safe" keeps 30% headroom (35,000 reads a day). With a database near 15,000 documents the backup
would take all of it.

| Profile                   | Assumption                                                    | Reads per user per day | Max users | Safe users |
| ------------------------- | ------------------------------------------------------------- | ---------------------- | --------- | ---------- |
| Light                     | 1 open, little data, no History                               | ~30                    | ~1,600    | ~1,100     |
| Typical                   | 3 opens, 30 workouts, 10 routines, 10 contacts, History once  | ~200                   | ~250      | ~175       |
| Heavy, after about a year | 3 opens, full History, about 25 contacts                      | ~330                   | ~150      | ~105       |
| Heavy on 2 devices        | The same on a phone and a computer                            | ~540                   | ~90       | ~65        |
| Extreme worst case        | 50 contacts, 6 opens, Show more twice per list, History twice | ~2,000                 | ~25       | ~17        |

Before T38 (lists without a limit) the typical profile cost about 225 reads a day and heavy use
on two devices about 1,160, which went over the quota for 50 users.

### Deploy days

After a deploy every user downloads the new version on their next open. A full download is about
467 KB gzip, so the 360 MB daily hosting transfer covers about **770 updates that day**. Other
days are served from the service worker's cache.

## Check it with real data

1. Firestore usage (reads per day):
   <https://console.firebase.google.com/project/sportime-4dc6e/firestore/usage>
2. Usage against the free quota (all products):
   <https://console.firebase.google.com/project/sportime-4dc6e/usage>
3. Google Cloud project usage, if the Firebase pages are not shown:
   <https://console.cloud.google.com/firestore/project-usage?project=sportime-4dc6e>
4. Apps connected right now: Metrics Explorer,
   <https://console.cloud.google.com/monitoring/metrics-explorer?project=sportime-4dc6e>, metric
   `firestore.googleapis.com/network/active_connections` (one per open tab or device).
5. Real reads per user = reads on a normal day ÷ people who used the app that day (Authentication
   → Users gives an approximation; the app has no analytics by design).
6. Safe capacity = 35,000 ÷ real reads per user.

Review the reads once a week. A sudden jump from one day to the next (for example 5,000 to
30,000) usually means a bug, such as a listener that keeps re-subscribing.

If reads approach 35,000 a day, in order of effort: lower the list page size (for example from 20
to 10), find the screen that reads too much, or move to Blaze.

## Limits of the Spark plan

| Limit                                 | Effect on SporTime                                                                                                                                                                  |
| ------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Daily Firestore quotas                | Capacity above.                                                                                                                                                                     |
| One user can use up the quota for all | A signed-in user running a script that reads their own data in a loop can exhaust the daily reads, and the app stops syncing for everyone. Rules limit what is read, not how often. |
| No backups of Google's                | Scheduled backups and point-in-time recovery need Blaze. The project's own daily copy covers it ([backups.md](backups.md)), but loses up to a day of changes.                       |
| No Cloud Functions                    | Everything runs in the app and is enforced by security rules (account deletion, sharing, receiving), which is why the rules are complex.                                            |
| No budget alerts                      | Usage must be checked by hand.                                                                                                                                                      |
| Cloud Storage                         | Not used today (profile photos come from Google). User uploads (photos, videos) would need Blaze.                                                                                   |
| No support or SLA                     | Normal for a small project.                                                                                                                                                         |

## Limits of SporTime's own design

Paying does not change these:

- Sign-in is Google only: people without a Google account cannot use the app.
- At most 50 contacts per user.
- A shared routine fits about 11 full stages. The rules are close to Firestore's complexity
  limits (expression count and 4096-character regexes); new fields on routines or the inbox cost
  room there.
- Sharing and receiving need a connection; they are not queued offline.
- The "New" mark on received routines is per device.
- No analytics, by the privacy promise: counting active users needs a privacy text change.
- On desktop Safari the sign-in popup may be blocked; sign-in then continues by redirect.

## Moving to Blaze

**How it works**

- The same no-cost quotas stay; you pay only beyond them.
- Reads beyond the quota cost a few cents per 100,000 (depends on the region). For example, 500
  typical users (about 100,000 reads a day) would cost roughly **1 to 2 dollars a month**.
- It needs a payment card.

**Main risk: Blaze has no spending cap.** Budget alerts only notify. The abuse or bug case above
stops the app on Spark but is **billed** on Blaze. Before switching:

1. Create a low budget alert (for example 5 dollars) with an email notice.
2. Watch the usage during the first week to have a baseline.
3. Have a manual brake ready: Firestore rules that refuse the reads **and keep accepting the
   writes**. Never refuse the writes: Firestore drops for good what a device had queued offline,
   as with App Check below. **Not tried yet**: prove it on the emulator before relying on it.

Not used, on purpose:

- **App Check enforcement.** Firestore drops for good the changes made offline when the device
  reconnects without a valid token
  ([firebase-js-sdk#10777](https://github.com/firebase/firebase-js-sdk/issues/10777), open on
  2026-12-29), which can happen with a blocker or a poor connection. Look at it again once fixed.
- **A Function that turns billing off.** Google warns that resources may be lost for good.
- **Google's spend caps.** They do not cover Firestore.

**What Blaze enables**

| Capability       | Use in SporTime                                                                                                                                           |
| ---------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Backups / PITR   | Optional: the project already has its own. Point-in-time recovery would add going back to any minute of the last 7 days.                                  |
| Cloud Functions  | Push notices ("someone shared a routine with you"), cleaning old inbox copies, server-side account deletion, counting active users without third parties. |
| Cloud Storage    | Exercise photos or videos uploaded by users.                                                                                                              |
| Budget alerts    | Automatic usage notices.                                                                                                                                  |
| No quota cut-off | The app does not stop syncing on a busy day.                                                                                                              |

## When to switch

Spark is enough today for up to 50 users, and the data already has a copy every day
([backups.md](backups.md)). Move to Blaze when any of these holds:

1. Reads approach 35,000 a day, the backup's included.
2. The database approaches 15,000 documents, where the backup stops.
3. Notifications or user uploads are wanted.

Order when switching: Blaze, then a budget alert the same day. The daily copy stays as it is.
