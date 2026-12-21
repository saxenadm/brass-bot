#!/bin/sh
# Full map, 2 players: self-play for its own position model (owner, 6 Dec: every map and player count).
# Same settings as night 1 on the Alternate Map (150 simulations, no model, 5% exploring moves), up to 10 hours.
# Then the training rows: the games, and 40,000 fast-player games on the full map. Waits for queue-p3.sh.
cd "$(dirname "$0")/.." || exit 1
while pgrep -f queue-p3.sh > /dev/null; do sleep 60; done
echo "== full2p self-play  $(date)"
node tools/collect-games.mjs --variant full-2p --games 6000 --hours ${FULL2P_HOURS:-10} --budget 150 --explore 0.05 --seed 4000001 \
  --out data/selfplay/full2p-night1.jsonl
echo "== check  $(date)"
node tools/check-games.mjs data/selfplay/full2p-night1.jsonl
echo "== rows  $(date)"
node tools/position-data.mjs --games data/selfplay/full2p-night1.jsonl --out data/model/full2p-search
node tools/position-data.mjs --fast 40000 --per 8 --variant full-2p --out data/model/full2p-fast
echo "ALL DONE $(date)"
