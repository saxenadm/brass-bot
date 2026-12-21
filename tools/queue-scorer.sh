#!/bin/sh
# 21 Dec (owner: today's plan). Fixed in advance. Each setup: A = Model preset + scorerShortlist (the learned move scorer,
# trained with soft labels from Expert Iteration night 1, picks the moves the search compares), B = Model preset (page,
# 21 Dec). New seeds. Run from a frozen worktree (worktrees/scorer); results to OUT. Then Expert Iteration night 2
# (tools/queue-night5.sh), unless NONIGHT=1.
cd "$(dirname "$0")/.." || exit 1
R=${OUT:-../../results/2026-12-21}; mkdir -p $R
exec >> $R/queue-scorer.log 2>&1
match() { # variant model policy objective deals seed name
  echo "== $1 scorer shortlist ($3) vs Model  $(date)"
  node tools/harness.mjs --a bot.js --b bot.js --mode search --variant $1 --budget-a 1000 --budget-b 1000 \
    --objective-a $4 --objective-b $4 --model-a models/$2.json --model-b models/$2.json --policy-a models/policy/$3.json \
    --cfg-a '{"valueTurns":4,"scorerShortlist":1}' --cfg-b '{"valueTurns":4}' --deals $5 --seed $6 ${THREADS:+--threads $THREADS} \
    --out $R/$7-scorer-vs-model.jsonl | tail -2
}
match alt-2p  position2        alt2p-policy2  lead  50 21101 alt2p
match full-2p full2p-position2 full2p-policy2 lead  50 21201 full2p
match full-3p full3p-position2 full3p-policy3 place 30 21301 3p
match full-4p full4p-position2 full4p-policy2 place 20 21401 4p
echo "MATCHES DONE $(date)"
[ -z "$NONIGHT" ] && sh tools/queue-night5.sh
