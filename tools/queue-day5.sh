#!/bin/sh
# 5-6 December, one after another, lengths fixed in advance:
#   1. confirm: position2 (1,000 simulations, stop after 4 turns) against Deep on new deals (100 paired deals, 200 games)
#   2. scale:   position2 at 4,000 against position2 at 1,000 (60 paired deals): does more search help now?
#   3. night3:  self-play with position2, as night 2 (half the games against the 150 bot), up to 10 hours
cd "$(dirname "$0")/.." || exit 1
R=results/2026-12-05
M=models/position2.json
echo "== confirm  $(date)"
node tools/harness.mjs --a bot.js --b bot.js --mode search --budget-a 1000 --budget-b 1200 --model-a $M \
  --cfg-a '{"valueTurns":4}' --deals 100 --seed 11001 --out $R/value-confirm-position2.jsonl
echo "== scale  $(date)"
node tools/harness.mjs --a bot.js --b bot.js --mode search --budget-a 4000 --budget-b 1000 --model-a $M --model-b $M \
  --cfg-a '{"valueTurns":4}' --cfg-b '{"valueTurns":4}' --deals 60 --seed 12001 --out $R/value-scale-position2.jsonl
echo "== night3  $(date)"
node tools/collect-games.mjs --games 6000 --hours 10 --budget 1000 --explore 0.05 --seed 3000001 --model $M \
  --cfg '{"valueTurns":4}' --other '{"budget":150,"cfg":{"valueTurns":0}}' --other-share 0.5 --out data/selfplay/night3.jsonl
echo "ALL DONE $(date)"
