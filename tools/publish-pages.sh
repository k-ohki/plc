#!/bin/sh
# web/ の中身を gh-pages ブランチ(GitHub Pagesの公開元)へ反映する
set -eu
cd "$(dirname "$0")/.."
root=$(pwd) work=$(mktemp -d)
source=$(git rev-parse --short HEAD)
if git fetch -q origin gh-pages 2>/dev/null; then
  git worktree add -q --detach "$work" FETCH_HEAD
else
  git worktree add -q --detach "$work" HEAD
  git -C "$work" checkout -q --orphan gh-pages
fi
git -C "$work" rm -rqf --ignore-unmatch .
cp -r "$root/web/." "$work/"
touch "$work/.nojekyll"
git -C "$work" add -A
if ! git -C "$work" diff --cached --quiet; then
  git -C "$work" commit -qm "Publish web/ from $source"
  git -C "$work" push -q origin HEAD:refs/heads/gh-pages
fi
git worktree remove --force "$work"
