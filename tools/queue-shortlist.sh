#!/bin/zsh
# Step 4 gate (3 Dec): do 24 candidates per search (A) beat today's 12 (B), both at 1200 simulations? Fixed 100 deals
# (200 games), no early stop. Run from a frozen checkout (worktrees/runs); results go to the main checkout.
cd "$(dirname "$0")/.."
R=results/2026-12-03
git rev-parse HEAD; shasum bot.js engine.js data.js tools/harness.mjs
echo "START shortlist24 $(date)"
node tools/harness.mjs --a bot.js --b bot.js --cfg-a '{"shortlist":24}' --mode search --budget 1200 --deals 100 --threads 6 \
  --out $R/search-shortlist24.jsonl > $R/search-shortlist24.log 2>&1
echo "DONE shortlist24 exit=$? $(date)"
echo "ALL DONE $(date)"
