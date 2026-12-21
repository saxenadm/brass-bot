#!/bin/sh
# Night 2 (4-5 December): self-play with the model search, so the next model learns the positions this bot steers into.
# Model search: valueTurns 4, 1000 simulations. In half the games one seat is the current bot (150 simulations, played
# out) instead, so the data is not only the model bot against itself. 5% of moves by the fast player. Seeds from 2,000,001.
cd "$(dirname "$0")/.." || exit 1
node tools/collect-games.mjs --out data/selfplay/night2.jsonl --games 6000 --hours 10 --budget 1000 --explore 0.05 --seed 2000001 \
  --model models/position1.json --cfg '{"valueTurns":4}' --other '{"budget":150,"cfg":{"valueTurns":0}}' --other-share 0.5
echo "ALL DONE $(date)"
