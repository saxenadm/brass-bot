#!/bin/sh
# Full map, 2 players, night 2 (owner, 7 Dec): the same step that took the Alternate Map model from 45% to 66.9% against
# Deep. Waits for the running chain (process id WAIT, the queue-resume.sh chain), then:
#   1. Self-play with the model search (full2p-position1, 1,000 simulations, stop after 4 turns); in half the games one
#      seat is the 150-simulation bot, played out. 5% fast-player moves. 10 hours. Seeds from 6,000,001.
#   2. Check, rows (data/model/full2p-search2), train full2p-position2 on night 1 + night 2 search games + the fast games.
#   3. full2p-position2 against Deep on the same 40 paired deals as full2p-position1's 52.5% (seed 17001, 80 games).
#   4. Then on new deals: 100 paired deals (200 games, seed 17501). Lengths fixed in advance.
# Start detached: .venv/bin/python tools/start-detached.py tools/queue-full2p-night2.sh WAIT=<pid> PIDFILE=queue2.pid
cd "$(dirname "$0")/.." || exit 1
R=results/2026-12-08; mkdir -p $R
LOG=$R/queue-full2p-night2.log
{
echo "== waiting for process ${WAIT:-none}  $(date)"
if [ -n "$WAIT" ]; then while kill -0 "$WAIT" 2>/dev/null; do sleep 60; done; fi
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
echo "== full2p-position2 vs Deep, new deals  $(date)"
node tools/harness.mjs --a bot.js --b bot.js --mode search --variant full-2p --budget-a 1000 --budget-b 1200 \
  --model-a models/full2p-position2.json --cfg-a '{"valueTurns":4}' --deals 100 --seed 17501 --out $R/full2p-position2-vs-deep-new.jsonl
echo "ALL DONE $(date)"
} >> $LOG 2>&1
