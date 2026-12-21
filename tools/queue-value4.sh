#!/bin/sh
# How much does comparing 24 moves instead of 12 help the model-based search? Same simulations (4000) and model on both sides.
# 60 paired deals, length fixed in advance. Usage: queue-value4.sh [pid to wait for first]
cd "$(dirname "$0")/.." || exit 1
[ -n "$1" ] && while kill -0 "$1" 2>/dev/null; do sleep 20; done
M=models/position1.json
echo "== moves 24 v 12  $(date)"
node tools/harness.mjs --a bot.js --b bot.js --mode search --budget 4000 --model-a $M --model-b $M \
  --cfg-a '{"valueTurns":4,"shortlist":24}' --cfg-b '{"valueTurns":4,"shortlist":12}' --deals 60 --seed 9001 --out results/2026-12-04/value-moves24.jsonl
echo "ALL DONE $(date)"
