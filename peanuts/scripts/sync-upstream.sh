#!/bin/sh
# sync-upstream.sh: brings the original project's newest code into this fork, then tells what to do about conflicts.
#   sh peanuts/scripts/sync-upstream.sh            fetch upstream (remote `upstream`, added when missing) and merge it into the current branch
# After a clean merge: build with build-fork.sh (a new release APK needs a new stage: build-fork.sh --stage <apk> <folder>), then push.
# A conflict: git status shows the files; keep upstream's version of anything this fork did not write (git checkout --theirs <file>), merge by hand
# only what the fork's README ("This fork's changes") lists. Do not rewrite published history: merge, never rebase.
set -eu
cd "$(git rev-parse --show-toplevel)"
UP=${UPSTREAM_URL:-https://github.com/igawa6/peanuts-native.git}
git remote get-url upstream >/dev/null 2>&1 || git remote add upstream "$UP"
[ -z "$(git status --porcelain --untracked-files=no)" ] || { echo "sync-upstream: commit or stash your changes first" >&2; exit 1; }
git fetch upstream
branch=$(git rev-parse --abbrev-ref upstream/HEAD 2>/dev/null | sed 's#^upstream/##'); branch=${branch:-main}
echo "upstream/$branch is $(git rev-list --count HEAD..upstream/$branch) commit(s) ahead"
git merge --no-edit "upstream/$branch" || { echo; echo "sync-upstream: conflicts in:"; git diff --name-only --diff-filter=U; exit 1; }
echo "merged. Next: sh peanuts/scripts/build-fork.sh, then push."
