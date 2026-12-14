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
if git diff --quiet HEAD -- "${files[@]}"; then
  echo "Snapshot unchanged."
  exit 0
fi

git diff --check HEAD -- "${files[@]}"
git -c user.name='github-actions[bot]' -c user.email='41898282+github-actions[bot]@users.noreply.github.com' \
  commit --only -m "$message" -- "${files[@]}"
git push origin HEAD:refs/heads/main
