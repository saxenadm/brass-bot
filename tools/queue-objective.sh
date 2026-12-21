#!/bin/sh
# Owner, 9 Dec: the page's real choice with 3-4 players. A = Model (1,000 simulations, 4 turns, "Finish high"),
# B = Normal (400, played out) with "Beat the leader". Same deals as the model-vs-Normal matches (both sides there used
# "Finish high"), so the two can be compared deal by deal. Lengths fixed in advance: 30 deals x 3 seats, 20 deals x 4 seats.
# Waits for the running queue (WAIT = its process id).
cd "$(dirname "$0")/.." || exit 1
R=results/2026-12-09; mkdir -p $R
exec >> $R/queue-objective.log 2>&1
echo "== waiting for process ${WAIT:-none}  $(date)"
if [ -n "$WAIT" ]; then while kill -0 "$WAIT" 2>/dev/null; do sleep 60; done; fi
echo "== 3p model (place) vs Normal (lead)  $(date)"
node tools/harness.mjs --a bot.js --b bot.js --mode search --variant full-3p --budget-a 1000 --budget-b 400 \
  --objective-a place --objective-b lead --model-a models/full3p-position1.json --cfg-a '{"valueTurns":4}' \
  --deals 30 --seed 17101 --out $R/3p-model-place-vs-normal-lead.jsonl
echo "== 4p model (place) vs Normal (lead)  $(date)"
node tools/harness.mjs --a bot.js --b bot.js --mode search --variant full-4p --budget-a 1000 --budget-b 400 \
  --objective-a place --objective-b lead --model-a models/full4p-position1.json --cfg-a '{"valueTurns":4}' \
  --deals 20 --seed 17201 --out $R/4p-model-place-vs-normal-lead.jsonl
echo "ALL DONE $(date)"
