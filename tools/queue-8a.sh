#!/bin/zsh
# Waits for the overnight chain (pid $1) to exit, then measures item 8a: turn search on (A) vs off (B).
# Runs from this worktree; results go to the main checkout.
cd worktrees/turns
R=results/2026-12-02
echo "WAITING for $1, $(date)"
while ps -p $1 -o command= | grep -q overnight.sh; do sleep 30; done
echo "START $(date)"
shasum bot.js engine.js data.js tools/harness.mjs
node tools/harness.mjs --a bot.js --b bot.js --cfg-a '{"turnSearch":true}' \
  --mode search --budget 150 --sprt 0,20 --deals 300 --threads 6 \
  --out $R/search-turnsearch.jsonl
echo "DONE exit=$? $(date)"
