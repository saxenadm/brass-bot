#!/bin/zsh
# Night 1 of training games for the position model: waits for the shortlist test, then plays for 10 hours.
# Run from a frozen checkout (worktrees/collect); games go to the main checkout's data/ folder (not in git).
cd "$(dirname "$0")/.."
M=.
while pgrep -f tools/queue-shortlist.sh > /dev/null; do sleep 60; done
git rev-parse HEAD
echo "START collect $(date)"
node tools/collect-games.mjs --out $M/data/selfplay/night1.jsonl --games 4000 --hours 10 --budget 150 --threads 6
echo "ALL DONE exit=$? $(date)"
