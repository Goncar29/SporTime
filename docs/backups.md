# Backups

How Sportime's data is protected, and what to do when some is lost.

Every day GitHub copies the whole database, encrypts the copy and keeps it for 4 weeks in a private repository, `Goncar29/sportime-backups`. It is free and works with every computer off.

What GitHub keeps can only be opened with a key that only the owner has. But to encrypt a copy, a machine of GitHub's has **everyone's data in its memory** for some seconds, not encrypted. It is never written to its disk, and GitHub destroys the machine after each run. So for those seconds the data depends on GitHub, and on the commit of this repository that the workflow names.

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

Recovering compares a copy with the database for the paths you name, and writes nothing until you ask. It never deletes. It needs Node 24, [age](https://github.com/FiloSottile/age), `gh` signed in and the private key.

Use bash, in the folder of this repository: if the terminal is zsh, type `bash` first, as its `read` is another one. **Paste one block at a time**, and keep the same terminal to the end.

1. **Stop what is losing it.** If it is a bug, publish the fix first.

2. **Choose the last copy from before the loss**, and take the run's ID from its line:

   ```bash
   gh run list -R Goncar29/sportime-backups -w backup.yml --status success -L 30
   ```

3. **Download it.** It asks for that ID. The file stays encrypted on the disk:

   ```bash
   read -rp "Run's ID: " run
   ```

   ```bash
   dir="$(mktemp -d)"
   gh run download "$run" -R Goncar29/sportime-backups -n backup -D "$dir"
   key="$(ls ~/sportime-keys/*.age | tail -n 1)"
   echo "$key"
   ```

   The last line shows the newest key. A copy from before the last change of key only opens with the older one: set `key` to that file.

4. **Get access for an hour.** In [Cloud Shell](https://shell.cloud.google.com), signed in as the owner, run `gcloud auth print-access-token`. Then paste here what it gives. It is not shown, nor kept in the history:

   ```bash
   read -rsp "Access token: " BACKUP_ACCESS_TOKEN; echo; export BACKUP_ACCESS_TOKEN
   ```

5. **Say whose data.** The uid is in the Firebase console, under Authentication:

   ```bash
   read -rp "uid: " uid
   ```

6. **Compare.** The copy is opened straight into the script. Never write it to a file: it has everyone's data.

   ```bash
   age -d -i "$key" "$dir"/*.age |
     node scripts/backup/runRecover.ts --list "users/$uid"
   ```

   | It says     | The document is                                   |
   | ----------- | ------------------------------------------------- |
   | `missing`   | In the copy, but not in the database              |
   | `different` | In both, with other content                       |
   | `equal`     | In both, the same                                 |
   | `extra`     | In the database, but not in the copy: a newer one |

   `missing` is not always lost: its owner may have deleted it on purpose.

7. **Put back what is missing.** Name only what was lost:

   ```bash
   age -d -i "$key" "$dir"/*.age |
     node scripts/backup/runRecover.ts --create-missing "users/$uid"
   ```

8. **Compare again** with step 6, and then **close it all**:

   ```bash
   unset BACKUP_ACCESS_TOKEN
   rm -r "$dir"
   ```

### Other paths

Name as many as needed, one after another, in the place of `"users/$uid"`:

- One collection of an account: `"users/$uid/history"`. A single document: that and its id.
- An entry of the search by email. Read the email first, as anything typed in a command stays in the history:

  ```bash
  read -rp "Email: " email
  ```

  The path is `"directory/${email,,}"`: the entries are in lower case.

A path that is in neither the copy nor the database stops everything before writing, as it is a mistake in the path.

### If a document was spoiled

`--replace-different`, instead of `--create-missing`, puts the copy's version over it. What its owner changed since the copy is lost, so name that one document.

### If it says something was not written

- **Changed after they were compared:** someone wrote it meanwhile, so it was left alone.
- **May already be written:** an answer was lost on the way.
- **It stopped at a group of writes:** it tells how many were written before.

In all of them, compare again and repeat the step: it only does what is left.

### If the whole database was lost

Every account has to be named. The script refuses to write `users` whole, as it would bring back the accounts deleted since the copy, whose owners asked for it. After steps 1 to 4, this gets the names ready, in the memory of the terminal alone:

```bash
list="$(
  age -d -i "$key" "$dir"/*.age |
    node scripts/backup/runRecover.ts --list users directory |
    sed -nE 's/^missing +"((users|directory)\/[^/"\\]+)["/].*/\1/p' | sort -u
)"
```

If it says that path 2 is in neither, nobody was in the search by email: take `directory` out and repeat it.

With the list of Authentication open beside it, answer `y` only for those that are there. It has both the uids and the emails:

```bash
mapfile -t names < <(printf '%s' "$list")
echo "${#names[@]} names"
keep=()
for name in "${names[@]}"; do
  read -rp "$name is in Authentication? [y/N] " answer
  if [[ "$answer" == y ]]; then keep+=("$name"); fi
done
```

```bash
age -d -i "$key" "$dir"/*.age |
  node scripts/backup/runRecover.ts --create-missing "${keep[@]}"
```

Compare again: nothing must be `missing`. Then close it all.

```bash
age -d -i "$key" "$dir"/*.age |
  node scripts/backup/runRecover.ts "${keep[@]}"
```

```bash
unset BACKUP_ACCESS_TOKEN list names keep
rm -r "$dir"
```

An id with a quote or a backslash is not in that list. To see if there is one, repeat the first block before closing.

The fields come back exactly as they were. The times Firestore keeps of when each document was created and updated are new; the app does not use them.

## How to know it works

- **If a copy fails, GitHub writes an email** to whoever last changed the schedule of the workflow. Nothing is kept from a failed run.
- **If it stops running, nobody is told**, and after 28 days there is no copy left. That is what the weekly check is for.

### Every week

It takes a few minutes, writes nothing, and proves the key, the file and the script. In bash, in the folder of this repository, one block at a time:

1. There must be a green run for each day. The page of a run tells how many documents each collection had: a sudden drop is a sign of lost data.

   ```bash
   gh run list -R Goncar29/sportime-backups -w backup.yml -L 8
   ```

2. Download the last copy:

   ```bash
   run="$(gh run list -R Goncar29/sportime-backups -w backup.yml --status success -L 1 --json databaseId --jq '.[0].databaseId')"
   dir="$(mktemp -d)"
   gh run download "$run" -R Goncar29/sportime-backups -n backup -D "$dir"
   key="$(ls ~/sportime-keys/*.age | tail -n 1)"
   ```

3. Paste the token of Cloud Shell (step 4 above), and then your own uid:

   ```bash
   read -rsp "Access token: " BACKUP_ACCESS_TOKEN; echo; export BACKUP_ACCESS_TOKEN; read -rp "Your uid: " uid
   ```

4. Almost everything must be `equal`. The first line must tell a copy of today or yesterday:

   ```bash
   age -d -i "$key" "$dir"/*.age | node scripts/backup/runRecover.ts "users/$uid"
   ```

5. **Close it all**, also if something failed:

   ```bash
   unset BACKUP_ACCESS_TOKEN
   rm -r "$dir"
   ```

## What it costs

The free plan gives 50,000 reads a day to everyone, from midnight in California.

- A copy reads each document once, one more for every thousand to count them, and 1,500 more at worst for requests that are tried again. **Over 15,000 documents nothing is copied** and the run fails.
- That limit is **of each run, not of the day**: one can cost about 16,500 reads, so three take nearly all of them, and the app stops for everyone.
- Comparing reads the documents of the database under the paths named, with the same limit. Recovering compares first, so it reads them again.

So in one day, besides the daily run:

| Near 15,000 documents                              | Safe                     |
| -------------------------------------------------- | ------------------------ |
| Runs by hand, or comparisons with `users` whole    | **One**, of either       |
| Comparisons and recoveries of single accounts      | About ten                |
| Comparisons with `users` whole when it is all lost | They cost almost nothing |

GitHub refuses a run by hand if there were already 2 in the last 20 hours, done or in progress. It does not count the failed ones, which may have read too. To run it on purpose: `gh workflow run backup.yml -R Goncar29/sportime-backups -f run_anyway=true`. The daily run is never refused, but **Re-run is, always**: GitHub does not count it as another run. Start a new one by hand instead.

- When the documents get near 15,000, choose: a higher `--limit` in the workflow, or the Blaze plan ([capacity-and-plans.md](capacity-and-plans.md)).
- Putting back is one write for each document, of the 20,000 a day.
- GitHub's free plan keeps 500 MB of these files in all, so about 17 MB each day.

## The key

Whoever has it can read everyone's data in any copy they get. Whoever loses it has no backups.

It is a file in `~/sportime-keys`, outside any repository, locked with a passphrase. Its **public key**, which starts with `age1`, is no secret: it is what closes the copies, and it is the variable `AGE_RECIPIENT` of the private repository.

**Making the first one, or changing it**, is the same. On the owner's computer, with `age` installed (`sudo apt install age`):

```bash
bash scripts/backup/newKey.sh
```

It never touches the key there was. It asks for the passphrase, checks that the new key opens what it closes, and only then tells the public key and the two steps that are left: keep the file in a second place, and save the public key as the variable. If anything fails, it leaves no file and tells no public key, and the backups go on as they were. It refuses if the home folder is itself a git repository: rename that `.git` if it is an empty one.

Use the same version of `age` or a newer one to open a copy: what version 1.4 makes does not open with one before 1.3. The workflow brings its own, and takes the keys of any.

**Keeping it.** The file in two places, one of them off this computer: for example here, and on a USB stick at home. The passphrase in a password manager, never beside the file. Never put either in a repository, an email or a chat, nor in GitHub's secrets.

**After changing it:**

1. Run the workflow by hand, wait until it is green, and do the weekly check: it proves the new key. Before that, the last copy still opens only with the old one.
2. Keep the old file for 4 weeks, as the copies until then only open with it. Then delete it from both places.

- **If the key was lost**, change it at once: the copies there are can no longer be opened.
- **If someone else may have it**, change it at once too, and after step 1 delete the old copies from the page of each run.

## What may stay on a disk

| What                              | Where                                                    | Cleaning it                                                                                    |
| --------------------------------- | -------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| A downloaded copy, encrypted      | The folder in `$dir`, under `/tmp`                       | `rm -r "$dir"`. If the terminal was closed: `find /tmp -name 'sportime-*.age' 2>/dev/null`     |
| The same, downloaded with browser | The downloads folder, as `backup.zip`                    | Delete it, and empty the trash                                                                 |
| The key, locked                   | `~/sportime-keys`, its second place, and any PC's backup | It stays. Old ones, 4 weeks after changing them                                                |
| The passphrase                    | The password manager                                     | It stays                                                                                       |
| uids and emails                   | What `--list` shows on the terminal                      | Close the terminal                                                                             |
| Opened data                       | Never in a file. The system may move memory to its swap  | Nothing to do if the disk is encrypted. If not, restart after recovering, and see it as a risk |

Never add `>` or `tee` after `age -d`: that would write everyone's data, or the key, to a file.

## Setting it up

In this order, as the privacy text must tell of the copies before they exist:

1. Publish the app with the privacy text that tells of them.
2. Create the private repository `Goncar29/sportime-backups`, and get its id: `gh api repos/Goncar29/sportime-backups --jq .id`.
3. Make the key, as above, and save `AGE_RECIPIENT`.
4. In [Cloud Shell](https://shell.cloud.google.com), as the owner of the project, upload [`scripts/backup/setup.sh`](../scripts/backup/setup.sh) and run `bash setup.sh <id>`. It lets the main branch of that repository, while it is private, read Firestore, and nothing else. It creates no key, and can be run again.
5. Save the variables it prints.
6. Copy [`scripts/backup/backup.workflow.yml`](../scripts/backup/backup.workflow.yml) to `.github/workflows/backup.yml` in the private repository, with the full id of a reviewed commit of this one where it says so.
7. Run it by hand (`gh workflow run backup.yml -R Goncar29/sportime-backups`), and do the weekly check.

**A change in `scripts/backup/` does not reach the copies by itself.** The workflow uses the commit it names: change it there after reviewing the new one.

Anyone who can write to the private repository can read the whole database, so nobody else should have access to it.

## Turning it off

1. `gh workflow disable backup.yml -R Goncar29/sportime-backups`.
2. In Cloud Shell, `bash setup.sh --remove`. It ends by checking that nothing is left that can read the database, and fails if there is. An access lent just before lasts up to 10 minutes more.
3. The copies expire within 4 weeks. To delete them before, use the page of each run.
4. Change the privacy text, once the last copy is gone.

Changing how long they are kept means changing the privacy text too.
