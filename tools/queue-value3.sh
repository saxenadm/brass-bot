#!/bin/sh
# queue-value2.sh: valueTurns 4 at 1000 simulations (12 moves) was level with Deep (1200 played out, 24 moves) in a tenth of the time.
# Here: 8000 simulations (so 24 moves) against Deep; about 3.7 s against 5.0 s a search. 60 paired deals, length fixed in advance.
cd "$(dirname "$0")/.." || exit 1
echo "== deep8000  $(date)"
node tools/harness.mjs --a bot.js --b bot.js --mode search --budget-a 8000 --budget-b 1200 --model-a models/position1.json \
  --cfg-a '{"valueTurns":4}' --deals 60 --seed 8001 --out results/2026-12-04/value-deep8000.jsonl
echo "ALL DONE $(date)"
