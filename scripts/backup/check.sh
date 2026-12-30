#!/usr/bin/env bash
# The weekly check of the backups (docs/backups.md): `bash scripts/backup/check.sh`.
#
# It looks at the runs of the last week, and opens the last copy with the owner's key. It asks only
# for the key's passphrase, writes nothing and does not touch the database. With --quick it asks for
# nothing, and opens no copy.
set -euo pipefail

REPOSITORY="Goncar29/sportime-backups"
KEYS="$HOME/sportime-keys"
# Of every day, with room for the hours GitHub may be late.
MAX_HOURS=36
here="$(cd "$(dirname "$0")" && pwd)"
# Only the tests set it.
now="${CHECK_NOW:-$(date +%s)}"

problems=0
good() { printf '  ok       %s\n' "$1"; }
problem() {
  printf '  PROBLEM  %s\n' "$1"
  problems=$((problems + 1))
}
stop() {
  echo "$1" >&2
  exit 1
}
NO_ANSWER="GitHub did not answer: check the connection, and gh auth status."

quick=""
if [[ $# -eq 1 && "$1" == "--quick" ]]; then
  quick="yes"
elif [[ $# -gt 0 ]]; then
  stop "Usage: bash check.sh [--quick]"
fi

echo "The backups of Sportime"
is_private="$(gh api "repos/$REPOSITORY" --jq .private)" || stop "$NO_ANSWER"
if [[ "$is_private" == "true" ]]; then
  good "The repository is private."
else
  problem "The repository is public: make it private now."
fi

state="$(gh api "repos/$REPOSITORY/actions/workflows/backup.yml" --jq .state)" || stop "$NO_ANSWER"
if [[ "$state" == "active" ]]; then
  good "The daily run is on."
else
  problem "The daily run is off (${state}): gh workflow enable backup.yml -R $REPOSITORY"
fi

# The newest first: its id and when it was made.
runs="$(gh run list -R "$REPOSITORY" -w backup.yml --status success -L 40 \
  --json databaseId,createdAt --jq '.[] | "\(.databaseId) \(.createdAt)"')" || stop "$NO_ANSWER"
if [[ -z "$runs" ]]; then
  problem "There is no copy at all."
  exit 1
fi
read -r last_id last_time <<<"$runs"

hours=$(((now - $(date -d "$last_time" +%s)) / 3600))
if ((hours < MAX_HOURS)); then
  good "The last copy is ${hours} hours old."
else
  problem "The last copy is ${hours} hours old: the daily run is not working."
fi

# From yesterday back, and only since the first copy there is.
first_day="$(tail -n 1 <<<"$runs" | cut -d ' ' -f 2 | cut -c 1-10)"
missing=""
for back in 1 2 3 4 5 6 7; do
  day="$(date -u -d "@$((now - back * 86400))" +%Y-%m-%d)"
  if [[ "$day" < "$first_day" ]]; then break; fi
  if ! grep -q " ${day}T" <<<"$runs"; then missing+=" $day"; fi
done
if [[ -z "$missing" ]]; then
  good "No day of the last week is without a copy."
else
  problem "Days without a copy:${missing}."
fi

# What each run said of itself. A sudden drop is a sign of lost data.
last_count=""
most=0
while read -r id _; do
  log="$(gh run view "$id" -R "$REPOSITORY" --log)" || stop "$NO_ANSWER"
  count="$(sed -nE 's/.*Copied ([0-9]+) documents.*/\1/p' <<<"$log" | head -n 1)"
  if [[ -z "$count" ]]; then continue; fi
  last_count="${last_count:-$count}"
  if ((count > most)); then most=$count; fi
done < <(head -n 7 <<<"$runs")
if [[ -z "$last_count" ]]; then
  problem "The runs do not say how many documents they copied."
elif ((last_count * 10 < most * 9)); then
  problem "The last copy has ${last_count} documents, and one of the last 7 had ${most}: see if data was lost."
elif ((last_count > 12000)); then
  problem "${last_count} documents: over 15,000 nothing is copied. See What it costs, in docs/backups.md."
else
  good "The last copy has ${last_count} documents, and none of the last 7 had many more."
fi

if [[ -n "$quick" ]]; then
  echo "  -        The copy was not opened, as asked."
else
  dir="$(mktemp -d)"
  trap 'rm -rf "$dir"' EXIT
  gh run download "$last_id" -R "$REPOSITORY" -n backup -D "$dir" || stop "$NO_ANSWER"
  # The name of a key has its date: the last one is the newest.
  key="$(find "$KEYS" -maxdepth 1 -name '*.age' 2>/dev/null | sort | tail -n 1)" || true
  if [[ -z "$key" ]]; then
    problem "There is no key in ${KEYS}."
  elif told="$(age -d -i "$key" "$dir"/*.age | node "$here/runCheck.ts")"; then
    opened="${told%% *}"
    if [[ "$opened" == "$last_count" ]]; then
      good "The key opens the last copy, and it is whole:"
    else
      problem "The copy has ${opened} documents, but its run said ${last_count:-nothing}:"
    fi
    sed 's/^/             /' <<<"$told"
  else
    problem "The last copy did not open: try again with care for the passphrase. If it was closed before the last change of key, see The key, in docs/backups.md."
  fi
fi

if ((problems > 0)); then
  printf '\nThere are problems: %s. See docs/backups.md.\n' "$problems"
  exit 1
fi
printf '\nAll is well.\n'
