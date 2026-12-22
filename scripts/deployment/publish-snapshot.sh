#!/usr/bin/env bash
# The scheduled jobs may publish only their own tracked public snapshots.
set -euo pipefail

if [[ ${GITHUB_REF:-} != refs/heads/main || $(git branch --show-current) != main ]]; then
  echo "Snapshot updates require a main checkout." >&2
  exit 1
fi

case "${1:-}" in
  github)
    files=(src/js/data/github-stats.json src/js/data/work-evidence.js)
    message='chore(data): refresh public GitHub statistics and work evidence'
    ;;
  panchang)
    files=(src/assets/data/kalnirnay-panchang.json)
    message='chore(calendar): refresh the official daily Panchang'
    ;;
  *)
    echo "Expected a github or panchang snapshot." >&2
    exit 1
    ;;
esac

for file in "${files[@]}"; do
  git ls-files --error-unmatch -- "$file" >/dev/null
  test -s "$file"
done
# Compare with main, not the bot branch. A failed PR creation still leaves
# a diff here on the next refresh unless main already has the desired data.
if git diff --quiet HEAD -- "${files[@]}"; then
  echo "Snapshot unchanged."
  exit 0
fi

git diff --check HEAD -- "${files[@]}"
branch="automation/snapshot-$1"
ref="refs/heads/$branch"

# Build from main in a separate index so unrelated staged changes stay local.
index_dir=$(mktemp -d)
trap 'rm -rf "$index_dir"' EXIT
export GIT_INDEX_FILE="$index_dir/index"
git read-tree HEAD
git add -u -- "${files[@]}"
tree=$(git write-tree)

# Retain the previous bot tip as a parent so updates are fast-forwards,
# even when main has advanced or the last PR was squash-merged.
parents=(-p HEAD)
remote=$(git ls-remote --heads origin "$ref")
if [[ -n $remote ]]; then
  git fetch --no-tags origin "$ref"
  if [[ $(git rev-parse 'FETCH_HEAD^{tree}') == "$tree" ]]; then
    echo "Snapshot branch already up to date."
    parents=()
  elif [[ $(git rev-parse FETCH_HEAD) != "$(git rev-parse HEAD)" ]]; then
    parents+=(-p FETCH_HEAD)
  fi
fi
if (( ${#parents[@]} )); then
  commit=$(git -c user.name='github-actions[bot]' -c user.email='41898282+github-actions[bot]@users.noreply.github.com' \
    commit-tree "$tree" "${parents[@]}" -m "$message")
  git push origin "$commit:$ref"
fi

# Also recover when a previous push succeeded but PR creation failed.
owner=${GITHUB_REPOSITORY%%/*}
existing=$(gh api "repos/$GITHUB_REPOSITORY/pulls?state=open&base=main&head=$owner:$branch" --jq '.[0].html_url // empty')
if [[ -n $existing ]]; then
  echo "Open snapshot pull request: $existing"
else
  gh pr create --repo "$GITHUB_REPOSITORY" --base main --head "$branch" \
    --title "$message" --body "Generated from main. Review the latest snapshot before merging. Scheduled refreshes reuse this branch."
fi
