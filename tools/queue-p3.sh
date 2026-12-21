#!/bin/sh
# position3 (nights 1-3) against position2, both 1,000 simulations, stopping after 4 turns. 60 paired deals (120 games),
# length fixed in advance. Waits for queue-day6.sh.
cd "$(dirname "$0")/.." || exit 1
while pgrep -f queue-day6.sh > /dev/null; do sleep 60; done
R=results/2026-12-06
echo "== p3  $(date)"
node tools/harness.mjs --a bot.js --b bot.js --mode search --budget-a 1000 --budget-b 1000 --model-a models/position3.json --model-b models/position2.json \
  --cfg-a '{"valueTurns":4}' --cfg-b '{"valueTurns":4}' --deals 60 --seed 16001 --out $R/value-p3-vs-p2.jsonl
echo "ALL DONE $(date)"
