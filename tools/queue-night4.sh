#!/bin/sh
# Owner, 19-20 Dec: Expert Iteration night 1. Self-play on all four setups with each setup's page model (Model search:
# 1,000 simulations, 4 turns), half the games with one seat at the 150-simulation bot, 5% exploring moves. The games now
# save every candidate's search mean and count ('alts'): soft labels for the move scorer. Gumbel stays off (it did not
# beat Model, 19 Dec). HOURS per setup (default 3.5). Waits for the pid in $WAIT (alt2p scorer training) first.
# Runs from the frozen checkout worktrees/night4 (data/ links to the main data/).
cd "$(dirname "$0")/../worktrees/night4" || exit 1
MAIN=../..; R=$MAIN/results/2026-12-20; mkdir -p $R
exec >> $R/queue-night4.log 2>&1
[ -n "$WAIT" ] && while kill -0 $WAIT 2>/dev/null; do sleep 60; done
for S in "alt-2p night4 position2 9100001" "full-2p full2p-night3 full2p-position2 9200001" \
         "full-3p full3p-night3 full3p-position2 9300001" "full-4p full4p-night3 full4p-position2 9400001"; do
  set -- $S
  echo "== $1 self-play -> data/selfplay/$2.jsonl  $(date)"
  node tools/collect-games.mjs --variant $1 --out data/selfplay/$2.jsonl --games 6000 --hours ${HOURS:-3.5} --budget 1000 \
    --explore 0.05 --seed $4 --model models/$3.json --cfg '{"valueTurns":4}' \
    --other '{"budget":150,"cfg":{"valueTurns":0}}' --other-share 0.5
  node tools/check-games.mjs data/selfplay/$2.jsonl | tail -3
done
echo "ALL DONE $(date)"
