#!/bin/sh
# After queue-full2p.sh. 2 players first (owner, 6 Dec), then 3-4 players as soon as possible. Lengths fixed in advance.
#   1. Train the full-map 2-player position model; test it (1,000 simulations, stop after 4 turns) against Deep
#      (1,200, games played out): 40 paired deals (80 games).
#   2. 3- and 4-player self-play, 8 hours each (150 simulations, 'place' objective, no model), then rows (the games and
#      40,000 fast-player games each) and a model each.
#   3. Each 3-4 player model (1,000 simulations, stop after 4 turns) against Normal (400, games played out), both
#      'place': 30 deals x 3 seats and 20 deals x 4 seats.
#   4. 'place' against 'lead' at Normal, 3 and 4 players: the objective itself.
cd "$(dirname "$0")/.." || exit 1
while pgrep -f queue-full2p.sh > /dev/null; do sleep 60; done
R=results/2026-12-07; mkdir -p $R
echo "== train full2p  $(date)"
.venv/bin/python tools/position-train.py --search full2p-search --fast full2p-fast --variant full-2p --name full2p-position1 \
  --out $R/full2p-position1 > $R/full2p-position1.log 2>&1 && cp data/model/full2p-position1.json models/full2p-position1.json
tail -6 $R/full2p-position1.log
echo "== full2p model vs Deep  $(date)"
node tools/harness.mjs --a bot.js --b bot.js --mode search --variant full-2p --budget-a 1000 --budget-b 1200 \
  --model-a models/full2p-position1.json --cfg-a '{"valueTurns":4}' --deals 40 --seed 17001 --out $R/full2p-model-vs-deep.jsonl
for N in 3 4; do
  echo "== ${N}p self-play  $(date)"
  node tools/collect-games.mjs --variant full-${N}p --games 6000 --hours 8 --budget 150 --explore 0.05 --seed $((5000001 + N * 100000)) \
    --out data/selfplay/full${N}p-night1.jsonl
  node tools/check-games.mjs data/selfplay/full${N}p-night1.jsonl
  node tools/position-data.mjs --games data/selfplay/full${N}p-night1.jsonl --out data/model/full${N}p-search
  node tools/position-data.mjs --fast 40000 --per 8 --variant full-${N}p --out data/model/full${N}p-fast
  .venv/bin/python tools/position-train.py --search full${N}p-search --fast full${N}p-fast --variant full-${N}p --name full${N}p-position1 \
    --out $R/full${N}p-position1 > $R/full${N}p-position1.log 2>&1 && cp data/model/full${N}p-position1.json models/full${N}p-position1.json
  tail -5 $R/full${N}p-position1.log
done
echo "== 3p model vs Normal  $(date)"
node tools/harness.mjs --a bot.js --b bot.js --mode search --variant full-3p --budget-a 1000 --budget-b 400 --objective place \
  --model-a models/full3p-position1.json --cfg-a '{"valueTurns":4}' --deals 30 --seed 17101 --out $R/3p-model-vs-normal.jsonl
echo "== 4p model vs Normal  $(date)"
node tools/harness.mjs --a bot.js --b bot.js --mode search --variant full-4p --budget-a 1000 --budget-b 400 --objective place \
  --model-a models/full4p-position1.json --cfg-a '{"valueTurns":4}' --deals 20 --seed 17201 --out $R/4p-model-vs-normal.jsonl
echo "== 3p place vs lead  $(date)"
node tools/harness.mjs --a bot.js --b bot.js --mode search --variant full-3p --budget 400 --objective-a place --objective-b lead \
  --deals 30 --seed 18001 --out $R/3p-place-vs-lead.jsonl
echo "== 4p place vs lead  $(date)"
node tools/harness.mjs --a bot.js --b bot.js --mode search --variant full-4p --budget 400 --objective-a place --objective-b lead \
  --deals 20 --seed 19001 --out $R/4p-place-vs-lead.jsonl
echo "ALL DONE $(date)"
