# Backups

How Sportime's data is protected, and what to do when some is lost.

Every day GitHub copies the whole database, encrypts the copy and keeps it for 4 weeks in a private repository, `Goncar29/sportime-backups`. It is free and works with every computer off. GitHub only has the lock: the key that opens the copies is only the owner's.

| Protection                                          | Against                                                       |
| --------------------------------------------------- | ------------------------------------------------------------- |
| **Daily encrypted copy**, each one kept for 28 days | Data deleted or spoiled by a bug, a rules mistake or a person |
| **Delete protection** of the database, free         | Deleting the whole database by mistake                        |

## What is not protected

- **The accounts of Firebase Authentication.** A copy has the data under each account's id, not the account. If accounts are lost, that data has no owner.
- **Losing the private key.** Nobody can open the copies without it, not even GitHub.
- **Losing the Google account** that owns the project, or the GitHub one that has the copies.
- **What changed since the last copy**, up to a day.
- **What was lost over 4 weeks ago.**

## If data is lost

Recovering compares a copy with the database for the paths you name, and writes nothing until you ask. It never deletes. It needs this repository, Node 24, [age](https://github.com/FiloSottile/age), `gh` signed in, and the private key. The commands are for bash.

1. **Stop what is losing it.** If it is a bug, publish the fix first.

2. **Choose the last copy from before the loss**, and note its number:

   ```bash
   gh run list -R Goncar29/sportime-backups -w backup.yml --status success -L 30
   ```

3. **Download it.** It stays encrypted on the disk:

   ```bash
   dir="$(mktemp -d)"
   gh run download <number> -R Goncar29/sportime-backups -n backup -D "$dir"
   ```

4. **Get access for an hour.** In [Cloud Shell](https://shell.cloud.google.com), signed in as the owner, run `gcloud auth print-access-token`. Paste the result here. It is not shown, nor kept in the terminal's history:

   ```bash
   read -rs BACKUP_ACCESS_TOKEN && export BACKUP_ACCESS_TOKEN
   ```

5. **Compare.** The copy is opened straight into the script. Never write it to a file: it has everyone's data.

   ```bash
   set -o pipefail
   age -d -i sportime-backup-key.age "$dir"/*.age |
     node scripts/backup/runRecover.ts --list users/<uid>
   ```

   A path is an account (`users/<uid>`), one of its collections (`users/<uid>/history`), a single document, or an entry of the search by email (`directory/<email>`). Name as many as needed. The uid is in the Firebase console, under Authentication.

   | It says     | The document is                                   |
   | ----------- | ------------------------------------------------- |
   | `missing`   | In the copy, but not in the database              |
   | `different` | In both, with other content                       |
   | `equal`     | In both, the same                                 |
   | `extra`     | In the database, but not in the copy: a newer one |

   `missing` is not always lost: its owner may have deleted it on purpose.

6. **Put back what is missing**, with the same command and `--create-missing` before the paths. Name only what was lost.

7. **Only if a document was spoiled**, `--replace-different` puts the copy's version over it. What its owner changed since the copy is lost, so name that one document.

8. **Compare again**, and then close it all: `unset BACKUP_ACCESS_TOKEN`, and delete the folder in `$dir`.

A document that changes between comparing and writing is left alone, and the script says how many. If it stops halfway, run it again: it only does what is left.

**If a whole collection was lost**, compare with `users` alone and `--list` to see whose data is missing. It does not write that way, as it would bring back deleted accounts too. Check each uid in Authentication, and name only those that are still there.

The fields come back exactly as they were. The times Firestore keeps of when each document was created and updated are new; the app does not use them.

## What it costs

- A copy reads each document once, and one more for every thousand to count them. The free plan gives 50,000 reads a day to everyone.
- **Over 15,000 documents nothing is copied** and the run fails, so the backup never stops the app. Then choose: a higher `--limit` in the workflow, or the Blaze plan ([capacity-and-plans.md](capacity-and-plans.md)).
- Failed requests are tried again 5 times at most in the whole run, which reads 1,500 documents more at worst.
- Each run by hand costs the same as the daily one.
- Comparing reads every document under the paths named. Putting back is one write each, of the 20,000 a day.
- GitHub's free plan keeps 500 MB of these files in all, so about 17 MB each day.

## How to know it works

- **If a copy fails, GitHub writes an email** to whoever last changed the schedule of the workflow. Nothing is kept from a failed run.
- **If it never starts, nobody is told.** That is what the monthly check is for.
- The page of each run tells how many documents each collection had. A sudden drop is a sign of lost data.

### Every month

1. There is a green run for each of the last days: `gh run list -R Goncar29/sportime-backups -w backup.yml -L 30`.
2. The number of documents makes sense, and is far from 15,000.
3. Open the last copy and compare your own account, as in steps 3 to 5 above. It writes nothing, and proves the key, the file and the script. Almost everything must be `equal`.

## The key

Whoever has it can read everyone's data in any copy they get. Whoever loses it has no backups.

**Making it.** Once, on the owner's computer:

```bash
sudo apt install age
age-keygen | age -p -a > sportime-backup-key.age
```

It asks for a passphrase that protects the file, and shows the **public key**, which starts with `age1`. The public key is no secret: it is the lock. Save it as the variable `AGE_RECIPIENT` of the private repository:

```bash
gh variable set AGE_RECIPIENT -R Goncar29/sportime-backups --body "age1..."
```

**Keeping it.** In two places, one of them off this computer: for example the file here, and its text in a password manager or on a USB stick at home. Keep the passphrase in the password manager, not beside the file. Never put either in a repository, an email or a chat, nor in GitHub's secrets.

**Changing it.** Make another one and save its public key in the variable. It is used from the next copy on. Keep the old key for 4 weeks, as the copies until then only open with it.

- **If it was lost**, change it at once: the copies there are can no longer be opened.
- **If someone else may have it**, change it, run the workflow by hand, check the new copy, and delete the old ones from the page of each run.

## Setting it up

In this order, as the privacy text must tell of the copies before they exist:

1. Publish the app with the privacy text that tells of them.
2. Make the key, as above.
3. Create the private repository `Goncar29/sportime-backups`, and get its id: `gh api repos/Goncar29/sportime-backups --jq .id`.
4. In [Cloud Shell](https://shell.cloud.google.com), as the owner of the project, upload [`scripts/backup/setup.sh`](../scripts/backup/setup.sh) and run `bash setup.sh <id>`. It lets the main branch of that repository, and nothing else, read Firestore. It creates no key, and can be run again.
5. Save the variables it prints, and `AGE_RECIPIENT`.
6. Copy [`scripts/backup/backup.workflow.yml`](../scripts/backup/backup.workflow.yml) to `.github/workflows/backup.yml` in the private repository, with the full id of a reviewed commit of this one where it says so.
7. Run it by hand (`gh workflow run backup.yml -R Goncar29/sportime-backups`), and do the monthly check.

**A change in `scripts/backup/` does not reach the copies by itself.** The workflow uses the commit it names: change it there after reviewing the new one.

Anyone who can write to the private repository can read the whole database, so nobody else should have access to it.

## Turning it off

1. `gh workflow disable backup.yml -R Goncar29/sportime-backups`.
2. In Cloud Shell, `bash setup.sh --remove`: no repository can read the database any more.
3. The copies expire within 4 weeks. To delete them before, use the page of each run.
4. Change the privacy text, once the last copy is gone.

Changing how long they are kept means changing the privacy text too.
