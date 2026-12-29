#!/usr/bin/env bash
# Lets the private repository of the backups read Firestore, and nothing else (backups D7).
# For the project's owner, in Google Cloud Shell. It can be run again: it only does what is missing.
#
#   bash setup.sh <numeric id of the private repository>
#   bash setup.sh --remove
#
# The id: gh api repos/Goncar29/sportime-backups --jq .id
# No key is created: GitHub proves who it is on each run, and Google lends it access for a while.
set -euo pipefail

PROJECT="sportime-4dc6e"
REPOSITORY="Goncar29/sportime-backups"
BRANCH="refs/heads/main"
POOL="github-backups"
PROVIDER="github"
ACCOUNT="backup-reader@${PROJECT}.iam.gserviceaccount.com"
READ_ROLE="roles/datastore.viewer"
ACT_AS_ROLE="roles/iam.workloadIdentityUser"

step() { printf '\n==> %s\n' "$1"; }
fail() {
  printf '%s\n' "$1" >&2
  exit 1
}

pools() { gcloud iam workload-identity-pools "$@" --project="$PROJECT" --location=global; }
providers() { pools providers "$@" --workload-identity-pool="$POOL"; }
accounts() { gcloud iam service-accounts "$@" --project="$PROJECT"; }

# These ask for whole lists: not being in one is an answer, while asking for one thing fails the
# same when it is not there as when Google cannot tell. Any failure is told and stops everything,
# so call them in a line of their own, where bash sees it.
CANNOT_TELL="Google did not answer what there is: nothing more was done. Read the error above."

# From lines of a name and a state: ACTIVE, DELETED (Google keeps them for 30 days, and their
# names stay taken) or nothing.
state_in() {
  local name state
  while IFS=$'\t' read -r name state; do
    if [[ "$name" == */"$2" ]]; then printf '%s\n' "$state"; fi
  done <<<"$1"
}
pool_state() {
  local list
  list="$(pools list --show-deleted --format='value(name,state)')" || fail "$CANNOT_TELL"
  state_in "$list" "$POOL"
}
# Only when the pool is active: without it, there is no list to ask for.
provider_state() {
  local list
  list="$(providers list --show-deleted --format='value(name,state)')" || fail "$CANNOT_TELL"
  state_in "$list" "$PROVIDER"
}
account_if_there() {
  local list email
  list="$(accounts list --format='value(email)')" || fail "$CANNOT_TELL"
  while read -r email; do
    if [[ "$email" == "$ACCOUNT" ]]; then printf '%s\n' "$email"; fi
  done <<<"$list"
}

# The account's roles in the project, each with the name it has there: Google changes that name
# when the account is deleted before its permission.
project_bindings() {
  local list role member
  list="$(gcloud projects get-iam-policy "$PROJECT" --flatten='bindings[].members' \
    --format='value(bindings.role,bindings.members)')" || fail "$CANNOT_TELL"
  while IFS=$'\t' read -r role member; do
    case "$member" in
      "serviceAccount:${ACCOUNT}" | "deleted:serviceAccount:${ACCOUNT}?uid="*)
        printf '%s\t%s\n' "$role" "$member"
        ;;
    esac
  done <<<"$list"
}
who_acts_as_account() {
  local list role member
  list="$(accounts get-iam-policy "$ACCOUNT" --flatten='bindings[].members' \
    --format='value(bindings.role,bindings.members)')" || fail "$CANNOT_TELL"
  while IFS=$'\t' read -r role member; do
    if [[ "$role" == "$ACT_AS_ROLE" ]]; then printf '%s\n' "$member"; fi
  done <<<"$list"
}

# A new account takes some seconds to be known everywhere.
patiently() {
  local try
  for try in 1 2 3 4 5; do
    if "$@" >/dev/null; then return 0; fi
    echo "    Not yet (${try} of 5)."
    sleep 10
  done
  echo "It did not work: read the error above, and run this again." >&2
  return 1
}

what_is_left() {
  local bindings account pool
  bindings="$(project_bindings)" || exit 1
  account="$(account_if_there)" || exit 1
  pool="$(pool_state)" || exit 1
  if [[ -n "$bindings" ]]; then echo "its permission to read"; fi
  if [[ -n "$account" ]]; then echo "the account"; fi
  if [[ "$pool" == "ACTIVE" ]]; then echo "GitHub's way in"; fi
}

remove() {
  # The APIs stay on: the app itself uses Firestore's.
  local bindings role member account pool provider left try

  step "Taking away the account's permission to read"
  bindings="$(project_bindings)"
  while IFS=$'\t' read -r role member; do
    if [[ -n "$role" ]]; then
      gcloud projects remove-iam-policy-binding "$PROJECT" --member="$member" --role="$role" \
        --all --quiet >/dev/null
    fi
  done <<<"$bindings"

  step "Deleting the account"
  account="$(account_if_there)"
  if [[ -n "$account" ]]; then accounts delete "$ACCOUNT" --quiet; fi

  step "Deleting GitHub's way in"
  pool="$(pool_state)"
  if [[ "$pool" == "ACTIVE" ]]; then
    provider="$(provider_state)"
    if [[ "$provider" == "ACTIVE" ]]; then providers delete "$PROVIDER" --quiet; fi
    pools delete "$POOL" --quiet
  fi

  step "Checking that nothing is left"
  for try in 1 2 3 4 5; do
    left="$(what_is_left)"
    if [[ -z "$left" ]]; then
      printf '\nDone, and checked: nothing is left that can read the database.\n'
      echo "An access lent just before may still last up to 10 minutes."
      return
    fi
    # A deletion takes some seconds to be known everywhere.
    echo "    Not yet (${try} of 5)."
    sleep 10
  done
  fail "Still there: $(paste -sd, - <<<"$left"). Run this again."
}

set_up() {
  local repository_id="$1" number member members other condition roles bindings pool provider account

  step "Turning on the APIs that lend access, and Firestore's"
  gcloud services enable iam.googleapis.com iamcredentials.googleapis.com sts.googleapis.com \
    firestore.googleapis.com --project="$PROJECT"

  step "Making the group for what comes from GitHub"
  pool="$(pool_state)"
  case "$pool" in
    ACTIVE) echo "    It is there." ;;
    DELETED) pools undelete "$POOL" ;;
    "") pools create "$POOL" --display-name="GitHub backups" ;;
    *) fail "The group is in a state this script does not know: ${pool}." ;;
  esac

  step "Trusting GitHub's word, only for the main branch of ${REPOSITORY}, while it is private"
  # The id as well as the name: whoever took the name after a deletion would have another id.
  condition="assertion.repository == '${REPOSITORY}'"
  condition+=" && assertion.repository_id == '${repository_id}'"
  condition+=" && assertion.ref == '${BRANCH}'"
  # Making it public by mistake stops the access, and with it the copies anyone could download.
  condition+=" && assertion.repository_visibility == 'private'"
  local settings=(
    --issuer-uri="https://token.actions.githubusercontent.com"
    --attribute-mapping="google.subject=assertion.sub,attribute.repository_id=assertion.repository_id"
    --attribute-condition="$condition"
  )
  # A new group takes some seconds to be known too.
  patiently providers list --format='value(name)'
  provider="$(provider_state)"
  case "$provider" in
    ACTIVE) providers update-oidc "$PROVIDER" "${settings[@]}" ;;
    DELETED)
      providers undelete "$PROVIDER"
      patiently providers update-oidc "$PROVIDER" "${settings[@]}"
      ;;
    "") patiently providers create-oidc "$PROVIDER" "${settings[@]}" ;;
    *) fail "GitHub's provider is in a state this script does not know: ${provider}." ;;
  esac

  step "Making the account the backups read with"
  account="$(account_if_there)"
  if [[ -n "$account" ]]; then
    echo "    It is there."
  else
    accounts create "${ACCOUNT%%@*}" --display-name="Reads Firestore for the backups"
  fi

  step "Letting that account read Firestore, and nothing else"
  patiently gcloud projects add-iam-policy-binding "$PROJECT" \
    --member="serviceAccount:${ACCOUNT}" --role="$READ_ROLE" --condition=None
  bindings="$(project_bindings)"
  roles="$(awk -F'\t' '$2 !~ /^deleted:/ { print $1 }' <<<"$bindings")"
  if [[ "$roles" != "$READ_ROLE" ]]; then
    fail "The account should only have ${READ_ROLE}, but it has: $(paste -sd' ' - <<<"$roles")"
  fi

  step "Letting only that repository act as the account"
  number="$(gcloud projects describe "$PROJECT" --format='value(projectNumber)')"
  member="principalSet://iam.googleapis.com/projects/${number}/locations/global"
  member+="/workloadIdentityPools/${POOL}/attribute.repository_id/${repository_id}"
  patiently accounts add-iam-policy-binding "$ACCOUNT" --member="$member" --role="$ACT_AS_ROLE"
  # One from an earlier run with another id.
  members="$(who_acts_as_account)"
  for other in $members; do
    if [[ "$other" != "$member" ]]; then
      accounts remove-iam-policy-binding "$ACCOUNT" --member="$other" --role="$ACT_AS_ROLE" \
        >/dev/null
    fi
  done

  cat <<VALUES

Done. These are the variables of the private repository. None is a secret:

  gh variable set GOOGLE_PROJECT -R ${REPOSITORY} --body "${PROJECT}"
  gh variable set GOOGLE_SERVICE_ACCOUNT -R ${REPOSITORY} --body "${ACCOUNT}"
  gh variable set GOOGLE_PROVIDER -R ${REPOSITORY} --body "projects/${number}/locations/global/workloadIdentityPools/${POOL}/providers/${PROVIDER}"
VALUES
}

# The last line starts it all, so a file cut on its way does nothing.
main() {
  if [[ $# -eq 1 && "$1" == "--remove" ]]; then
    remove
  elif [[ $# -eq 1 && "$1" =~ ^[1-9][0-9]*$ ]]; then
    set_up "$1"
  else
    echo "Usage: bash setup.sh <numeric id of ${REPOSITORY}> | --remove" >&2
    exit 1
  fi
}

main "$@"
