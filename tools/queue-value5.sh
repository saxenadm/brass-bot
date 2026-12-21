#!/bin/sh
# position2 (trained on night1 + night2 search games) against the page's Deep setting. Same 40 paired deals (80 games)
# and settings as queue-value2.sh's "deep" match, where position1 scored 45.0% (-2.0 VP), so the two compare directly.
# Length fixed in advance.
cd "$(dirname "$0")/.." || exit 1
R=results/2026-12-05
echo "== deep2  $(date)"
node tools/harness.mjs --a bot.js --b bot.js --mode search --budget-a 1000 --budget-b 1200 --model-a models/position2.json \
  --cfg-a '{"valueTurns":4}' --deals 40 --seed 7001 --out $R/value-deep-position2.jsonl
echo "ALL DONE $(date)"
