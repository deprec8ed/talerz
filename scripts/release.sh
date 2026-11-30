#!/usr/bin/env bash
# Release helper for the branch -> PR -> master flow.
#
#   scripts/release.sh prepare 0.2.0   on a clean master: creates release/0.2.0, bumps versions,
#                                      moves "Unreleased" in CHANGELOG.md under 0.2.0, commits, pushes.
#                                      Then open a PR release/0.2.0 -> master and merge it.
#   scripts/release.sh tag 0.2.0       on master after the merge: tags v0.2.0 and pushes the tag.
source "$(dirname "$0")/lib.sh"
cmd="${1:-}"; ver="${2:-}"
[[ "$ver" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]] || die "Usage: scripts/release.sh prepare|tag X.Y.Z"
[[ -z "$(git status --porcelain)" ]] || die "Working tree is not clean."

case "$cmd" in
  prepare)
    git checkout -q master && git pull -q --ff-only origin master
    git checkout -b "release/$ver"
    for f in package.json server/package.json web/package.json; do
      node -e "const f='$f',p=require('./'+f);p.version='$ver';require('fs').writeFileSync(f,JSON.stringify(p,null,2)+'\n')"
    done
    npm install --package-lock-only --silent
    today="$(date +%Y-%m-%d)"
    sed -i "0,/^## \[Unreleased\]/s//## [Unreleased]\n\n## [$ver] - $today/" CHANGELOG.md
    git add -A && git commit -q -m "chore(release): v$ver"
    git push -u origin "release/$ver"
    info "Pushed release/$ver. Open a PR into master, merge it, then run: scripts/release.sh tag $ver"
    ;;
  tag)
    git checkout -q master && git pull -q --ff-only origin master
    [[ "$(version)" == "$ver" ]] || die "master is at $(version), not $ver. Merge the release PR first."
    git tag -a "v$ver" -m "Talerz v$ver"
    git push origin "v$ver"
    info "Tagged v$ver. Deploy with: scripts/deploy.sh v$ver"
    ;;
  *) die "Usage: scripts/release.sh prepare|tag X.Y.Z" ;;
esac
