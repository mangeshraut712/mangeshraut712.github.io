#!/usr/bin/env bash
# Exercise the real Git publication path with a local remote and a fake GitHub CLI.
set -euo pipefail
publisher="$PWD/scripts/deployment/publish-snapshot.sh"
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
unset GIT_DIR GIT_WORK_TREE GIT_INDEX_FILE
export PATH="$tmp:$PATH" GITHUB_REF=refs/heads/main GITHUB_REPOSITORY=example/site
cat > "$tmp/gh" <<'MOCK'
#!/usr/bin/env bash
set -eu
case "$*" in
  "api repos/example/site/pulls?state=open&base=main&head=example:automation/snapshot-"*)
    kind=${2##*-}
    if test -f "../$kind.open"; then echo "PR for $kind"; fi ;;
  "pr create --repo example/site --base main --head automation/snapshot-"*)
    test ! -f ../fail
    kind=${8##*-}
    test ! -f "../$kind.open"
    touch "../$kind.open" ;;
  *) exit 1 ;;
esac
MOCK
chmod +x "$tmp/gh"
cd "$tmp"
git init -q --bare -b main remote.git
git init -q -b main work
cd work
git remote add origin ../remote.git
stats=src/js/data/github-stats.json
calendar=src/assets/data/kalnirnay-panchang.json
mkdir -p src/js/data src/assets/data
for file in "$stats" src/js/data/work-evidence.js "$calendar"; do echo initial > "$file"; done
git add src
git -c user.name=test -c user.email=test@example.invalid commit -qm base
git push -q origin main
git --git-dir=../remote.git config receive.denyNonFastForwards true
bash "$publisher" github
test -z "$(git ls-remote origin 'refs/heads/automation/*')"

echo private > unrelated
git add unrelated
echo updated > "$stats"
echo daily > "$calendar"
touch ../fail
if bash "$publisher" github; then exit 1; fi
first=$(git rev-parse origin/automation/snapshot-github)
rm ../fail
bash "$publisher" github
test -f ../github.open
test "$first" = "$(git rev-parse origin/automation/snapshot-github)"
test "$(git diff --name-only main "$first")" = "$stats"

echo refreshed > "$stats"
bash "$publisher" github
git merge-base --is-ancestor "$first" origin/automation/snapshot-github
test "$(git show "origin/automation/snapshot-github:$stats")" = refreshed
bash "$publisher" panchang
test -f ../panchang.open
test "$(git diff --name-only main origin/automation/snapshot-panchang)" = "$calendar"
test "$(git diff --cached --name-only)" = unrelated
test "$(git rev-parse main)" = "$(git rev-parse origin/main)"
