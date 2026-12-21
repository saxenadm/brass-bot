#!/bin/sh
# Owner, 7 Dec 21:30: full-map self-play tonight, the 3-4 player matches after it. Replaces the rest of queue-day7.sh
# (stopped during "3p model vs Normal"; that match resumes from its saved games) and queue-full2p-night2.sh.
#   1. Full map, 2 players, night 2: self-play with full2p-position1 search (1,000 simulations, 4 turns), half the games
#      against the 150-simulation bot, 10 hours; check, rows, train full2p-position2 on both nights.
#   2. full2p-position2 against Deep on the same 40 deals as full2p-position1's 52.5% (80 games).
#   3. The rest of queue-day7.sh: 3p model vs Normal (resumed), 4p model vs Normal, 'place' vs 'lead' at 3 and 4 players.
#   4. full2p-position2 against Deep on 100 new deals (200 games). Lengths fixed in advance.
cd "$(dirname "$0")/.." || exit 1
R=results/2026-12-08; R7=results/2026-12-07; mkdir -p $R
exec >> $R/queue-swap.log 2>&1
echo "== full2p night 2 self-play  $(date)"
node tools/collect-games.mjs --variant full-2p --out data/selfplay/full2p-night2.jsonl --games 6000 --hours 10 --budget 1000 \
  --explore 0.05 --seed 6000001 --model models/full2p-position1.json --cfg '{"valueTurns":4}' \
  --other '{"budget":150,"cfg":{"valueTurns":0}}' --other-share 0.5
node tools/check-games.mjs data/selfplay/full2p-night2.jsonl
node tools/position-data.mjs --games data/selfplay/full2p-night2.jsonl --out data/model/full2p-search2
echo "== train full2p-position2  $(date)"
.venv/bin/python tools/position-train.py --search full2p-search,full2p-search2 --fast full2p-fast --variant full-2p \
  --name full2p-position2 --out $R/full2p-position2 > $R/full2p-position2.log 2>&1 \
  && cp data/model/full2p-position2.json models/full2p-position2.json
tail -6 $R/full2p-position2.log
echo "== full2p-position2 vs Deep, same deals as position1  $(date)"
node tools/harness.mjs --a bot.js --b bot.js --mode search --variant full-2p --budget-a 1000 --budget-b 1200 \
  --model-a models/full2p-position2.json --cfg-a '{"valueTurns":4}' --deals 40 --seed 17001 --out $R/full2p-position2-vs-deep.jsonl
echo "== 3p model vs Normal (resumed)  $(date)"
node tools/harness.mjs --a bot.js --b bot.js --mode search --variant full-3p --budget-a 1000 --budget-b 400 --objective place \
  --model-a models/full3p-position1.json --cfg-a '{"valueTurns":4}' --deals 30 --seed 17101 --out $R7/3p-model-vs-normal.jsonl --resume 1
echo "== 4p model vs Normal  $(date)"
node tools/harness.mjs --a bot.js --b bot.js --mode search --variant full-4p --budget-a 1000 --budget-b 400 --objective place \
  --model-a models/full4p-position1.json --cfg-a '{"valueTurns":4}' --deals 20 --seed 17201 --out $R7/4p-model-vs-normal.jsonl
echo "== 3p place vs lead  $(date)"
node tools/harness.mjs --a bot.js --b bot.js --mode search --variant full-3p --budget 400 --objective-a place --objective-b lead \
  --deals 30 --seed 18001 --out $R7/3p-place-vs-lead.jsonl
echo "== 4p place vs lead  $(date)"
node tools/harness.mjs --a bot.js --b bot.js --mode search --variant full-4p --budget 400 --objective-a place --objective-b lead \
  --deals 20 --seed 19001 --out $R7/4p-place-vs-lead.jsonl
echo "== full2p-position2 vs Deep, new deals  $(date)"
node tools/harness.mjs --a bot.js --b bot.js --mode search --variant full-2p --budget-a 1000 --budget-b 1200 \
  --model-a models/full2p-position2.json --cfg-a '{"valueTurns":4}' --deals 100 --seed 17501 --out $R/full2p-position2-vs-deep-new.jsonl
echo "ALL DONE $(date)"
