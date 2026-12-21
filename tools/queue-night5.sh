#!/bin/sh
# Owner, 21 Dec: Expert Iteration night 2. Same settings as night 1 (tools/queue-night4.sh): self-play on all four
# setups with each setup's page model (Model search: 1,000 simulations, 4 turns), half the games with one seat at the
# 150-simulation bot, 5% exploring moves, saving every candidate's search mean and count ('alts'). HOURS per setup
# (default 3.5). Runs after tools/queue-scorer.sh in the frozen checkout worktrees/scorer (data/ links to the main data/).
cd "$(dirname "$0")/.." || exit 1   # run by queue-scorer.sh inside worktrees/scorer
MAIN=../..; R=$MAIN/results/2026-12-21; mkdir -p $R
exec >> $R/queue-night5.log 2>&1
for S in "alt-2p night5 position2 9150001" "full-2p full2p-night4 full2p-position2 9250001" \
         "full-3p full3p-night4 full3p-position2 9350001" "full-4p full4p-night4 full4p-position2 9450001"; do
  set -- $S
  echo "== $1 self-play -> data/selfplay/$2.jsonl  $(date)"
  node tools/collect-games.mjs --variant $1 --out data/selfplay/$2.jsonl --games 6000 --hours ${HOURS:-3.5} --budget 1000 \
    --explore 0.05 --seed $4 --model models/$3.json --cfg '{"valueTurns":4}' \
    --other '{"budget":150,"cfg":{"valueTurns":0}}' --other-share 0.5
  node tools/check-games.mjs data/selfplay/$2.jsonl | tail -3
done
echo "ALL DONE $(date)"
