#!/usr/bin/env bash
# Commits the staged files and pushes them to the orbital-data branch. Run inside the orbital-data checkout.
# Several workflows publish there, so when another one got in first, put our commit on top of its and push again.
# Each workflow writes its own files, so the two never conflict.
set -euo pipefail

git config user.name 'github-actions[bot]'
git config user.email '41898282+github-actions[bot]@users.noreply.github.com'
git commit -m "$1"

for attempt in 1 2 3 4 5; do
  if git push origin HEAD:orbital-data; then
    exit 0
  fi
  echo "Push $attempt was refused; adding the branch's newer commits first."
  sleep "${PUBLISH_RETRY_SECONDS:-$((attempt * 3))}"
  git fetch origin orbital-data
  git rebase FETCH_HEAD
done
echo "Could not publish to orbital-data after 5 attempts." >&2
exit 1
