#!/bin/sh
# Restart of queue-full2p.sh then queue-day7.sh as one chain, detached from any Claude session (6 Dec).
# Self-play resumes from the games already in data/selfplay/full2p-night1.jsonl (it skips seeds already played).
# Start it with tools/start-detached.py so it survives the session ending.
cd "$(dirname "$0")/.." || exit 1
echo "== resume  $(date)  FULL2P_HOURS=${FULL2P_HOURS:-10}" >> results/2026-12-06/queue-full2p.log
sh tools/queue-full2p.sh >> results/2026-12-06/queue-full2p.log 2>&1
mkdir -p results/2026-12-07
sh tools/queue-day7.sh >> results/2026-12-07/queue-day7.log 2>&1
