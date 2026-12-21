#!/bin/sh
# modelShortlist: position2 with 4 of its 12 shortlist moves picked by one step plus the model, against plain position2.
# Both 1,000 simulations, stopping after 4 turns. 60 paired deals (120 games), length fixed in advance.
cd "$(dirname "$0")/.." || exit 1
R=results/2026-12-06; mkdir -p $R
M=models/position2.json
echo "== mix4  $(date)"
node tools/harness.mjs --a bot.js --b bot.js --mode search --budget-a 1000 --budget-b 1000 --model-a $M --model-b $M \
  --cfg-a '{"valueTurns":4,"modelShortlist":4}' --cfg-b '{"valueTurns":4}' --deals 60 --seed 13001 --out $R/value-mix4.jsonl
echo "ALL DONE $(date)"
