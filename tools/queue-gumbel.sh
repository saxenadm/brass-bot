#!/bin/sh
# 19 Dec (owner: learned move scorer, then Gumbel root search behind a switch). Fixed in advance:
# 3 players, A = Model preset + Gumbel (gumbel 16, move scorer full3p-policy1), B = Model preset (position2, page as of 19 Dec).
# 30 deals x 3 seats (90 games), new seeds. Run from a frozen worktree (worktrees/gumbel); results to OUT.
cd "$(dirname "$0")/.." || exit 1
R=${OUT:-results/2026-12-19}; mkdir -p $R
exec >> $R/queue-gumbel.log 2>&1
echo "== 3p gumbel16 + policy1 vs Model  $(date)"
node tools/harness.mjs --a bot.js --b bot.js --mode search --variant full-3p --budget-a 1000 --budget-b 1000 \
  --objective-a place --objective-b place --model-a models/full3p-position2.json --model-b models/full3p-position2.json \
  --policy-a models/policy/full3p-policy1.json \
  --cfg-a '{"valueTurns":4,"gumbel":16}' --cfg-b '{"valueTurns":4}' --deals 30 --seed 19301 ${THREADS:+--threads $THREADS} --out $R/3p-gumbel16-vs-model.jsonl
echo "ALL DONE $(date)"
