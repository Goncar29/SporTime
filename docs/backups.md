# Backups

How Sportime's data is protected, and what to do when some is lost. The commands need the project's owner signed in to the Firebase CLI.

| Protection                               | Against                                                       | Needs               |
| ---------------------------------------- | ------------------------------------------------------------- | ------------------- |
| **Daily backups**, each kept for 4 weeks | Data deleted or spoiled by a bug, a rules mistake or a person | The Blaze plan      |
| **Delete protection** of the database    | Deleting the whole database by mistake                        | Nothing, it is free |

They do not cover the accounts of Firebase Authentication, nor losing the Google account that owns the project.

## If data is lost

A backup is never restored over the live database: it goes to a new one, beside it, and from there what is missing is copied back.

1. Find the last good backup: `pnpm exec firebase firestore:backups:list`.
2. Restore it to a new database:
   `pnpm exec firebase firestore:databases:restore --database recovered --backup <name of the backup>`.
3. Compare both, and copy back only what was lost. Leave out accounts deleted since then: their owners asked for it.
4. Delete the recovered database, which is billed while it exists.

## Setting them up

In this order, as the privacy text must tell of the backups before they exist:

1. Publish the app with the privacy text that tells of them.
2. Change the project to the Blaze plan, with a budget alert (see [capacity-and-plans.md](capacity-and-plans.md)).
3. Create the schedule: `pnpm exec firebase firestore:backups:schedules:create --recurrence DAILY --retention 4w`.
4. The next day, check that there is one, and restore it once to a new database to know that it works.

Changing how long they are kept means changing the privacy text too.
