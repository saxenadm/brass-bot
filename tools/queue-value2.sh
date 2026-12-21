#!/bin/sh
# Follow-up to queue-value.sh, where valueTurns 4 won the screening. New deals, lengths fixed in advance:
#   1. confirm:  valueTurns 4 at 1000 simulations against the current bot at 150 (100 paired deals)
#   2. deep:     the same against the page's Deep setting, 1200 simulations played out (40 paired deals)
#   3. t8:       valueTurns 8 at 500 simulations against valueTurns 4 at 1000, about equal time (60 paired deals)
cd "$(dirname "$0")/.." || exit 1
R=results/2026-12-04
M=models/position1.json
echo "== confirm  $(date)"
node tools/harness.mjs --a bot.js --b bot.js --mode search --budget-a 1000 --budget-b 150 --model-a $M \
  --cfg-a '{"valueTurns":4}' --deals 100 --seed 5001 --out $R/value-confirm.jsonl
echo "== deep  $(date)"
node tools/harness.mjs --a bot.js --b bot.js --mode search --budget-a 1000 --budget-b 1200 --model-a $M \
  --cfg-a '{"valueTurns":4}' --deals 40 --seed 7001 --out $R/value-deep.jsonl
echo "== t8  $(date)"
node tools/harness.mjs --a bot.js --b bot.js --mode search --budget-a 500 --budget-b 1000 --model-a $M --model-b $M \
  --cfg-a '{"valueTurns":8}' --cfg-b '{"valueTurns":4}' --deals 60 --seed 6001 --out $R/value-t8.jsonl
echo "ALL DONE $(date)"
