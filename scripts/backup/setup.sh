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

pools() { gcloud iam workload-identity-pools "$@" --project="$PROJECT" --location=global; }
providers() { pools providers "$@" --workload-identity-pool="$POOL"; }
accounts() { gcloud iam service-accounts "$@" --project="$PROJECT"; }

# ACTIVE, DELETED (Google keeps them for 30 days, and their names stay taken) or nothing.
pool_state() { pools describe "$POOL" --format='value(state)' 2>/dev/null || true; }
provider_state() { providers describe "$PROVIDER" --format='value(state)' 2>/dev/null || true; }
account_exists() { accounts describe "$ACCOUNT" >/dev/null 2>&1; }

project_roles() {
  gcloud projects get-iam-policy "$PROJECT" --flatten='bindings[].members' \
    --filter="bindings.members=serviceAccount:${ACCOUNT}" --format='value(bindings.role)'
}
who_acts_as_account() {
  accounts get-iam-policy "$ACCOUNT" --flatten='bindings[].members' \
    --filter="bindings.role=${ACT_AS_ROLE}" --format='value(bindings.members)'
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

remove() {
  # The APIs stay on: the app itself uses Firestore's.
  step "Taking away the account's permission to read"
  local role roles
  # On its own line, or a failure to list them would pass for having none.
  roles="$(project_roles)"
  for role in $roles; do
    gcloud projects remove-iam-policy-binding "$PROJECT" --member="serviceAccount:${ACCOUNT}" \
      --role="$role" --condition=None --quiet >/dev/null
  done
  step "Deleting the account"
  if account_exists; then accounts delete "$ACCOUNT" --quiet; fi
  step "Deleting GitHub's way in"
  if [[ "$(provider_state)" == "ACTIVE" ]]; then providers delete "$PROVIDER" --quiet; fi
  if [[ "$(pool_state)" == "ACTIVE" ]]; then pools delete "$POOL" --quiet; fi
  printf '\nDone: no repository can read the database now.\n'
}

set_up() {
  local repository_id="$1" number member members other condition roles

  step "Turning on the APIs that lend access, and Firestore's"
  gcloud services enable iam.googleapis.com iamcredentials.googleapis.com sts.googleapis.com \
    firestore.googleapis.com --project="$PROJECT"

  step "Making the group for what comes from GitHub"
  case "$(pool_state)" in
    ACTIVE) echo "    It is there." ;;
    DELETED) pools undelete "$POOL" ;;
    *) pools create "$POOL" --display-name="GitHub backups" ;;
  esac

  step "Trusting GitHub's word, only for the main branch of ${REPOSITORY}"
  # The id as well as the name: whoever took the name after a deletion would have another id.
  condition="assertion.repository == '${REPOSITORY}'"
  condition+=" && assertion.repository_id == '${repository_id}'"
  condition+=" && assertion.ref == '${BRANCH}'"
  local settings=(
    --issuer-uri="https://token.actions.githubusercontent.com"
    --attribute-mapping="google.subject=assertion.sub,attribute.repository_id=assertion.repository_id"
    --attribute-condition="$condition"
  )
  case "$(provider_state)" in
    ACTIVE) providers update-oidc "$PROVIDER" "${settings[@]}" ;;
    DELETED)
      providers undelete "$PROVIDER"
      patiently providers update-oidc "$PROVIDER" "${settings[@]}"
      ;;
    *) patiently providers create-oidc "$PROVIDER" "${settings[@]}" ;;
  esac

  step "Making the account the backups read with"
  if account_exists; then
    echo "    It is there."
  else
    accounts create "${ACCOUNT%%@*}" --display-name="Reads Firestore for the backups"
  fi

  step "Letting that account read Firestore, and nothing else"
  patiently gcloud projects add-iam-policy-binding "$PROJECT" \
    --member="serviceAccount:${ACCOUNT}" --role="$READ_ROLE" --condition=None
  roles="$(project_roles)"
  if [[ "$roles" != "$READ_ROLE" ]]; then
    printf 'The account should only have %s, but it has:\n%s\n' "$READ_ROLE" "$roles" >&2
    exit 1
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
