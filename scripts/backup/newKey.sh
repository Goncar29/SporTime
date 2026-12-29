#!/usr/bin/env bash
# Makes a key for the backups, the first one or the next (docs/backups.md): `bash newKey.sh`.
#
# The key only touches the disk locked with a passphrase, in a new file: the old key is never
# touched. Its public key is told only after proving that the file and the passphrase open what it
# closes, as a copy closed with a key that does not open is no copy.
set -euo pipefail
umask 077

FOLDER="$HOME/sportime-keys"
REPOSITORY="Goncar29/sportime-backups"
file="$FOLDER/backup-key-$(date +%Y-%m-%d-%H%M%S).age"
made=""
proven=""

leave_nothing_half_done() {
  if [[ -n "$proven" ]]; then return; fi
  if [[ -n "$made" ]]; then rm -f "$file"; fi
  echo "No key was made, and nothing was changed. The backups go on with the one they had." >&2
}
trap leave_nothing_half_done EXIT

for tool in age age-keygen; do
  if ! command -v "$tool" >/dev/null; then
    echo "There is no ${tool} here: sudo apt install age" >&2
    exit 1
  fi
done

mkdir -p "$FOLDER"
chmod 700 "$FOLDER"
if git -C "$FOLDER" rev-parse --git-dir >/dev/null 2>&1; then
  echo "$FOLDER is inside a repository, where a key must never be." >&2
  exit 1
fi

# It refuses to write over a file, whatever its name.
set -o noclobber
: >"$file"
made="yes"
set +o noclobber

echo "1 of 3. Choose a passphrase, and save it in your password manager first."
# age-keygen would tell the public key now, before anything is proven.
age-keygen 2>/dev/null | age -p -a >"$file"

echo "2 of 3. Type it again, from where you saved it: this opens the file."
public="$(age -d "$file" | age-keygen -y)"
if [[ ! "$public" =~ ^age1[0-9a-z]+$ ]]; then
  echo "The file does not have a key." >&2
  exit 1
fi

echo "3 of 3. Once more: this closes a word with the key, and opens it."
word="$(printf 'sportime' | age -r "$public" | age -d -i "$file")"
if [[ "$word" != "sportime" ]]; then
  echo "The key does not open what it closes." >&2
  exit 1
fi

proven="yes"
cat <<NEXT

The key works. It is in this file, locked with your passphrase:

  $file

Now, in this order:

1. Keep that file in a second place, off this computer.
2. Only then, make the backups use it from the next copy on:

   gh variable set AGE_RECIPIENT -R ${REPOSITORY} --body "${public}"
NEXT
