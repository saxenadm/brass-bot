# Brass Bot

An AI opponent for the board game **Brass: Lancashire**, used at a real table through a phone page. People enter their moves on the phone; the bot proposes its own move and explains it. It plays every setup: 2 players on the community Alternate Map or the full map, and 3 or 4 players.

**Project site, with diagrams of how it works:** https://saxenadm.github.io/brass-bot/

How it plays, in one paragraph: at each decision it lists the legal moves (about 50), shortlists about 12, and races them against each other in about 1,000 imagined games. Each imagined game deals the hidden cards at random, plays 4 turns, then asks a small neural network (the *position model*) how the game will end. Weak candidates are dropped round by round (successive halving). A second network (the *move scorer*) can pick the shortlist. Both networks are trained on the bot's own games.

## Quick start

Needs Node.js 18 or newer; the engine and bot have no npm dependencies.

```sh
npm test            # rule and behaviour tests
npm run check       # tests + random-game fuzzing + live-game tracking + build the phone page
open dist/index.html
```

`dist/index.html` is the phone page: one file, works offline, game state in the browser's local storage. Without trained weights (see below) it offers every preset except **Model**.

Training and analysis tools are in Python 3 with PyTorch:

```sh
python3 -m venv .venv && .venv/bin/pip install -r requirements.txt
```

## What's here, and what isn't

| Included | Not included (private) |
| --- | --- |
| Rules engine, bot, phone page, tests | Trained model weights (`models/`) |
| Self-play, training, match and analysis tools (`tools/`, `python/`) | Self-play games and training rows (`data/`), match results (`results/`) |
| The full research log (`docs/RESEARCH.md`) | Our own games against the bot (`fixtures/`): the tests built from them skip |
| The project site (`docs/index.html`) | The rulebooks and board pictures (`references/`, `assets/`): please buy the game |

Everything private can be regenerated with the tools; the numbers will differ a little, as self-play is random.

## Files

| File | Role |
| --- | --- |
| `data.js` | Maps, links, tiles, cards, markets and the setups (`VARIANTS`) |
| `engine.js` | Rules: `newGame`, `legalMoves`, `applyMove`, rounds, eras, scoring |
| `bot.js` | Hidden-card guessing (`determinize`), the quick heuristic player (`quickScore`, `policyMove`), the search (`searchAction`); settings in `CONFIG` |
| `value.js` | The position model's inputs and forward pass |
| `policy.js` | The move scorer's inputs and scoring |
| `describe.js`, `review.js`, `board.js` | Move descriptions, game review, board drawing |
| `page.html`, `build.js` | The phone page source; `build.js` bundles everything into `dist/index.html` |
| `test.js`, `fuzz.js`, `live.js` | Tests |
| `python/brass/` | A Python port of the engine and model inputs (`python/check_port.py` checks they agree) |

## Reproducing the study

The research log (`docs/RESEARCH.md`) records every experiment with its exact command. The core loop, for one setup:

```sh
# 1. Self-play (about 150 games an hour on 6 cores; we ran one night per setup)
node tools/collect-games.mjs --variant full-3p --out data/selfplay/3p.jsonl --budget 1000 --hours 8

# 2. Position model
node tools/position-data.mjs --games data/selfplay/3p.jsonl --out data/model/3p
node tools/position-data.mjs --fast 40000 --per 8 --variant full-3p --out data/model/3p-fast
.venv/bin/python tools/position-train.py --search 3p --fast 3p-fast --variant full-3p --name full3p-position1 --out results/full3p-position1
cp data/model/full3p-position1.json models/

# 3. Move scorer
node tools/quick-data.mjs --games data/selfplay/3p.jsonl --out data/policy/3p --after 1
.venv/bin/python tools/policy-train.py --data data/policy/3p --name full3p-policy1

# 4. A match: new against old, paired deals, every seat rotation
node tools/harness.mjs --variant full-3p --mode search --budget 1000 --a bot.js --b bot.js \
  --model-a models/full3p-position1.json --cfg-a '{"valueTurns":4}' --objective-a place --objective-b place --deals 30

# 5. Luck vs skill
.venv/bin/python tools/luck-skill.py
```

Copy trained weights to `models/` with the names in `build.js` (`PAGE_MODELS`) to put them in the phone page's Model preset. Games are split by seed: seed % 10 in 0–1 is held back for tests and never trained on.

## Rules

Rules follow the Roxley rulebook, plus the community 2-player variant (Alternate Map, 40-card deck, £25 start). Map, tiles and decks were checked by hand against a physical copy.

## Acknowledgements

AlphaZero (Silver et al.) and Expert Iteration (Anthony et al., 2017) for the self-play loop; successive halving (Karnin et al., 2013); Gumbel search (Danihelka et al., 2022); and [AlphaBurgundy](https://tabletopzero.com/writing/building-alphaburgundy/) for the luck-versus-skill method and the squashed-lead score.

## License

The code is under the [MIT License](LICENSE). *Brass* and its artwork belong to their owners and are not covered by it.

Brass Bot is an independent, non-commercial fan project, not affiliated with or endorsed by Roxley Games or the designers of *Brass*.
