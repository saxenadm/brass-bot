#!/bin/sh
# Owner, 10 Dec: tonight gathers training data rather than testing against Deep. 3 and 4 players, night 2: self-play with
# each setup's position model (Model search: 1,000 simulations, 4 turns, 'place'), half the games with one seat at the
# 150-simulation bot, 5% exploring moves, 8 hours each. Then rows and full{3,4}p-position2 trained on both nights.
# The games also feed the quickScore fit (search choices; explored moves are marked and left out).
# Runs from the frozen checkout worktrees/night2-3p4p (data/ is a link to the main data/); results go to the main repo.
# The new models are copied to the main repo's models/ but not put on the page.
cd "$(dirname "$0")/../worktrees/night2-3p4p" || exit 1
MAIN=../..; R=$MAIN/results/2026-12-10; mkdir -p $R
exec >> $R/queue-night-3p4p.log 2>&1
for N in 3 4; do
  echo "== ${N}p night 2 self-play  $(date)"
  node tools/collect-games.mjs --variant full-${N}p --out data/selfplay/full${N}p-night2.jsonl --games 6000 --hours ${HOURS:-8} --budget 1000 \
    --explore 0.05 --seed $((7000001 + N * 100000)) --model models/full${N}p-position1.json --cfg '{"valueTurns":4}' \
    --other '{"budget":150,"cfg":{"valueTurns":0}}' --other-share 0.5
done
for N in 3 4; do
  echo "== ${N}p check, rows, train  $(date)"
  node tools/check-games.mjs data/selfplay/full${N}p-night2.jsonl
  node tools/position-data.mjs --games data/selfplay/full${N}p-night2.jsonl --out data/model/full${N}p-search2
  .venv/bin/python tools/position-train.py --search full${N}p-search,full${N}p-search2 --fast full${N}p-fast --variant full-${N}p \
    --name full${N}p-position2 --out $R/full${N}p-position2 > $R/full${N}p-position2.log 2>&1 \
    && cp data/model/full${N}p-position2.json $MAIN/models/full${N}p-position2.json
  tail -6 $R/full${N}p-position2.log
done
echo "ALL DONE $(date)"
