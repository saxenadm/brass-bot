#!/bin/zsh
# Opponent model step 2 (2 Dec): search-mode runs, one after another, each new setting (A) vs the current bot (B).
# Run from a frozen checkout (worktrees/runs); results go to the main checkout.
cd "$(dirname "$0")/.."
R=results/2026-12-02
run() { # name, config for A
  echo "START $1 $2 $(date)"
  node tools/harness.mjs --a bot.js --b bot.js --cfg-a "$2" --mode search --budget 150 --sprt 0,20 --deals 300 --threads 6 \
    --out $R/search-$1.jsonl > $R/search-$1.log 2>&1
  echo "DONE $1 exit=$? $(date)"
}
git rev-parse HEAD; shasum bot.js engine.js data.js tools/harness.mjs
run coalcharge05 '{"oppCoalCharge":0.5}'
run develop05 '{"developCanal":0.5}'
run coal1-develop05 '{"oppCoalCharge":1,"developCanal":0.5}'
echo "ALL DONE $(date)"
