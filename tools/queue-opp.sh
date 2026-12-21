#!/bin/sh
# Opponent strength inside the bot's simulations (owner, 5 Dec). Each against the same bot with today's fast opponent.
# 60 paired deals (120 games) each, lengths fixed in advance.
#   1. steady: Deep (1,200, games played out) with a steadier simulated opponent (randomness 0.5 instead of 1.5)
#   2. look:   position2 (1,000, stop after 4 turns) with the opponent's first 4 simulated actions chosen by look-ahead
cd "$(dirname "$0")/.." || exit 1
R=results/2026-12-06; mkdir -p $R
M=models/position2.json
echo "== steady  $(date)"
node tools/harness.mjs --a bot.js --b bot.js --mode search --budget-a 1200 --budget-b 1200 \
  --cfg-a '{"oppNoise":0.5}' --deals 60 --seed 14001 --out $R/opp-steady.jsonl
echo "== look  $(date)"
node tools/harness.mjs --a bot.js --b bot.js --mode search --budget-a 1000 --budget-b 1000 --model-a $M --model-b $M \
  --cfg-a '{"valueTurns":4,"oppLook":4}' --cfg-b '{"valueTurns":4}' --deals 60 --seed 15001 --out $R/opp-look.jsonl
echo "ALL DONE $(date)"
