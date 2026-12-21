#!/bin/sh
# Position model in the search (valueTurns 1, 2, 4; 1000 simulations) against the current bot (150 simulations, played out).
# Screening: 60 paired deals each, length fixed in advance. The best one is then confirmed on new deals (--seed 5001).
cd "$(dirname "$0")/.." || exit 1
for t in 1 2 4; do
  echo "== valueTurns $t  $(date)"
  node tools/harness.mjs --a bot.js --b bot.js --mode search --budget-a 1000 --budget-b 150 --model-a models/position1.json \
    --cfg-a "{\"valueTurns\":$t}" --deals 60 --seed 4001 --out results/2026-12-04/value-t$t.jsonl
done
echo "ALL DONE $(date)"
