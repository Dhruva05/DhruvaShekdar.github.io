#!/usr/bin/env bash
# Builds the normal and GitHub Pages static exports from an isolated copy of the
# working tree, so the shared `.next/` of a running `next dev` is never touched.
#
#   scripts/agamemnon-snapshot-build.sh <evidence-dir>
#
# Writes <evidence-dir>/{normal.log,pages.log,build-inputs.sha256,snapshot.txt}
# and prints the snapshot path. Exports land in <snapshot>/out-normal and
# <snapshot>/out-pages. Evidence, masters and dependencies are not copied.
set -euo pipefail
evidence=${1:?evidence directory required}
workspace=$(pwd)
mkdir -p "$evidence"
evidence=$(cd "$evidence" && pwd)
snapshot=$(mktemp -d /tmp/agamemnon-build-XXXXXX)
rsync -a --exclude node_modules --exclude .next --exclude out --exclude audit-artifacts \
  --exclude .git --exclude docs/mythic-masters --exclude .DS_Store --exclude tsconfig.tsbuildinfo \
  ./ "$snapshot/project/"
ln -s "$workspace/node_modules" "$snapshot/project/node_modules"
hashes() {
  (cd "$1" && find src public scripts next.config.mjs package.json package-lock.json tsconfig.json \
    tailwind.config.ts postcss.config.js -type f ! -name .DS_Store | LC_ALL=C sort | xargs shasum -a 256)
}
hashes "$workspace" > "$evidence/build-inputs.sha256"
(cd "$snapshot/project" && npm run build > "$evidence/normal.log" 2>&1 && mv out out-normal)
(cd "$snapshot/project" && GITHUB_ACTIONS=true npm run build > "$evidence/pages.log" 2>&1 && mv out out-pages)
# The inputs must not have changed while the builds ran.
hashes "$snapshot/project" | diff - "$evidence/build-inputs.sha256" > /dev/null
echo "$snapshot" > "$evidence/snapshot.txt"
echo "$snapshot"
