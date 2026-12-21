#!/bin/sh
# 6 December: after queue-day5.sh (night 3 self-play) finishes, the shortlist test, then the opponent-strength tests.
cd "$(dirname "$0")/.." || exit 1
while pgrep -f queue-day5.sh > /dev/null; do sleep 60; done
tools/queue-mix.sh
tools/queue-opp.sh
