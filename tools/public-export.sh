#!/bin/sh
# Build the public copy of the repository in $1 (owner, 21 Dec: public GitHub repo saxenadm/brass-bot, fresh history).
# Leaves out: model weights, self-play data, results, the owner's games (fixtures/), rulebooks and board pictures
# (references/, assets/), and the private working notes (CLAUDE.md, docs/HANDOFF.md). Keeps an existing .git in $1.
# Local paths and the private dashboard link are made generic. Then runs the checks in the copy.
set -e
SRC="$(cd "$(dirname "$0")/.." && pwd)"; OUT="$1"
[ -n "$OUT" ] || { echo "usage: tools/public-export.sh <dir>"; exit 1; }
mkdir -p "$OUT"
find "$OUT" -mindepth 1 -maxdepth 1 ! -name .git -exec rm -rf {} +
cd "$SRC"
git ls-files -co --exclude-standard | grep -vE '^(references|assets|fixtures|models|results|dist|data|shots|worktrees|snapshots/private)/|^docs/HANDOFF\.md$|^CLAUDE\.md$' |
  while read -r f; do [ -f "$f" ] && mkdir -p "$OUT/$(dirname "$f")" && cp "$f" "$OUT/$f"; done
cd "$OUT"
grep -rlI "$SRC" . --exclude-dir=.git | while read -r f; do sed -i '' -e "s|$SRC/||g" -e "s|$SRC|.|g" "$f"; done
sed -i '' -E 's#\[([^]]*)\]\(https://claude\.ai/artifact/4VFNRExt5ViWHFRyKaZSnf\)#\1 (a private dashboard)#g' docs/RESEARCH.md
cat >> .gitignore <<'G'
# Private in the public repository: regenerate with the tools (see README)
models/
results/
fixtures/
references/
assets/
dist/
.venv/
G
touch docs/.nojekyll
if grep -rIlE "$HOME|claude\.ai/artifact/4VFN" . --exclude-dir=.git; then echo "private path or link left"; exit 1; fi
npm run check 2>&1 | grep -E "tests passed|FAIL|errors:|live games|bundle"
rm -rf dist
