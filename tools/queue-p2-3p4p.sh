#!/bin/sh
# Owner, 19 Dec: short match before putting the 3-4 player position2 models on the page.
# A = position2, B = position1, both the page's Model preset (1,000 simulations, 4 turns, "Finish high").
# New deals; lengths fixed in advance: 30 deals x 3 seats (90 games), 20 deals x 4 seats (80 games).
# Run from a frozen worktree (worktrees/match-p2); results go to the main checkout (OUT).
cd "$(dirname "$0")/.." || exit 1
R=${OUT:-results/2026-12-19}; mkdir -p $R
exec >> $R/queue-p2-3p4p.log 2>&1
echo "== 3p position2 vs position1  $(date)"
node tools/harness.mjs --a bot.js --b bot.js --mode search --variant full-3p --budget-a 1000 --budget-b 1000 \
  --objective-a place --objective-b place --model-a models/full3p-position2.json --model-b models/full3p-position1.json \
  --cfg-a '{"valueTurns":4}' --cfg-b '{"valueTurns":4}' --deals 30 --seed 19101 --out $R/3p-position2-vs-position1.jsonl
echo "== 4p position2 vs position1  $(date)"
node tools/harness.mjs --a bot.js --b bot.js --mode search --variant full-4p --budget-a 1000 --budget-b 1000 \
  --objective-a place --objective-b place --model-a models/full4p-position2.json --model-b models/full4p-position1.json \
  --cfg-a '{"valueTurns":4}' --cfg-b '{"valueTurns":4}' --deals 20 --seed 19201 --out $R/4p-position2-vs-position1.jsonl
echo "ALL DONE $(date)"
