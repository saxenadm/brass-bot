# Brass Bot: engine, bot and ML roadmap

Nov 30, 2026 · @CB

## Summary

We have a working Brass: Lancashire bot that plays the community 2-player variant and Roxley's 2-, 3- and 4-player games, used at the table from a phone page. It won its first game against the owner 166–149, so it is already competitive at the owner's level. Bot-vs-bot winners score about 100–135 VP, but mirror matches share blind spots and make a poor yardstick.

It has two parts. The rules engine (JavaScript) passes 33 targeted tests, random full games for every setup without an invariant violation, and 40 simulated live games per setup that tracked a hidden "real" table exactly. The bot runs determinized Monte Carlo search: it guesses the hidden cards, plays each candidate move to the end of the game many times with a hand-tuned heuristic player, and picks the move with the best average VP margin.

The heuristic player is the bottleneck. The search only knows what its simulated games teach it, and those games are played by hand-written rules. The recommended path is staged. First, make the engine faster and build a fair evaluation harness. Then tune the heuristic's weights automatically through self-play. Then learn a value network from self-play data, and finally move to AlphaZero-style training with a policy and value network guiding the search. Each stage is measured against the previous bot with paired games before it replaces it.

## Project status and decisions

This document is the project's source of truth. A new session (claude.ai or Claude Code) should start by reading it, then `CLAUDE.md` in the code. Every rule decision, owner answer and change is recorded here.

**Where things live.** The table page is the private claude.ai artifact "Brass Bot" ([link](https://claude.ai/artifact/G3vhPTaKcZiwndGi8rumpF)). The code is in `brass-bot.zip`: the latest copy is attached in the chat, and the same code builds the page.

**Decisions log** (newest first)

| Date | Decision | Source |
| --- | --- | --- |
| 2026-12-04 | Python for training, analysis and new tools, plus a Python copy of the rules engine and the model's inputs, checked against the JavaScript step by step. JavaScript stays for fast simulations and the phone page; a trained model reaches the phone as a file of numbers | Owner, on Claude's recommendation |
| 2026-12-04 | The position model passed its prediction test on held-back games, so it goes into the search next, to be judged by full-search games. The 17 collapsed self-play games stay in the training data | Test agreed with the owner 3 December; collapsed games: Claude |
| 2026-12-04 | The position model stays off in the page: it beat the current bot but lost to Deep at similar thinking time. The owner starts the exam games with the current Deep on 5 December, and the page is not changed while they are under way | Owner, after the strength tests |
| 2026-12-04 | "Match my score" will use the position model once a model-based "Beat the leader" works, with an extra output for the size of the final gap (a mean gap of 0 can hide +30 or −30). Judged by the average final gap against today's version | Owner, on Claude's proposal |
| 2026-12-04 | Overnight self-play with the model bot (4 turns, 1,000 simulations; in half the games one seat is the current bot), so the next position model learns the positions this bot reaches. One round of expert iteration, judged against Deep | Owner asked for overnight self-play; design: Claude |
| 2026-12-04 | Learn the hand-written move scoring (quickScore), which picks the moves the search compares: a policy network trained on the search's own choices, later with owner-labelled positions (DAgger). Measure first how often the owner's or a wide search's move is in today's shortlist | Owner |
| 2026-12-04 | One board drawing (board.js) for the dashboard and, after the exam games, the phone page: a game viewer, a simulation viewer and a labelling view in the dashboard, fed by positions, legal moves and simulations prepared on the laptop. As little command line as possible for the owner | Owner |
| 2026-12-03 | Deep considers 24 moves instead of 12 (63.5% over 200 games); Fast and Normal unchanged. Separate experiment: a bot that tries to match the owner's final score instead of beating it, with a much larger search (Max), on the phone page | Owner; self-play (harness) |
| 2026-12-03 | New direction: learn to judge positions from real game results (position model) instead of step 4, which would copy the search and its mistakes. First one night of self-play games and a prediction test on held-back games; stop if the model cannot beat today's simulations | Owner, on Claude's recommendation |
| 2026-12-03 | After game 5: first check whether the simulations are too optimistic about money (tools/money-check.mjs), before any step 4 data is collected. Then add a short reason beside a suggested move when its value depends on a later one, taken from the bot's own simulations (example: "uses the last iron; often followed by Iron Works IV over Blackburn") | Owner, on Claude's recommendation |
| 2026-12-03 | Opponent model step 2: coal charge and develop bonus both stay off (600 games each, no measurable gain). The retests of turn search and sellWait are dropped, since there is no stronger simulated opponent to retest them with. Next is step 4 (learn the fast player from the bot's own search), judged only by full-search games. Branch opponent-model merged into main | Owner, on Claude's recommendation |
| 2026-12-02 | Turn search (8a) stays switched off. Measured over 600 games: no gain (49.7%, −0.2 VP). The code is merged into main with the switch off, to be retested after the opponent model work | Owner; self-play (harness) |
| 2026-12-02 | Correction: game 2 and game 3 are one game. The game 2 export is the Canal Era of game 3 (same start, all 36 moves identical), so the Blackburn mine and the unsold Colne mill happened once, not twice. Earlier entries that say they repeated are wrong | Game records compared |
| 2026-12-02 | New order of work after turn search (8a) is measured: opponent model plan steps 1–2 (measure the simulation error, then make the simulated opponent self-interested), then step 4 (learn the fast player from the bot's own search) as the redesigned phase 2, in place of tuning weights to win self-play. Replaces the 1 December order, which had weight tuning before the opponent model | Owner, on Claude's recommendation |
| 2026-12-01 | This document is kept in two copies: this artifact and docs/RESEARCH.md in the repo. Every update goes into both in the same session | Owner |
| 2026-12-01 | Turn-order weight (item 8, step b) skipped. Order is now: two-action turn search (item 3, also called 8a), measure it, then phase 2 weight tuning. In heuristic self-play double turns went with losing more often than winning, though those doubles were accidents rather than plans, so this does not show that planned ones are bad | Owner, on Claude's recommendation |
| 2026-12-01 | Game 3: owner won 142–133 (30 Nov bot). Page republished with the 1 Dec changes after the game. Unneeded Canal Era coal mines and the unsold Colne mill repeat from game 2, so item 1 (opponent model) moves up in priority | Game record |
| 2026-12-01 | Items 4–7 done in code (page not republished; game 3 in progress): cash term adopted (penalty 0.5 VP per £ below £6 left after a move); a loan alone no longer forbids passing, so the search weighs loan vs pass; shortlist sized so every candidate gets at least 20 simulations per round, plus a close-call note; the page records the bot's draws. All bot settings now live in one CONFIG object the harness can override per side | Owner order; self-play measurements |
| 2026-12-01 | Owner's game-2 plan clarified: build two mills, connect them, sell both in one action. Added as an optional setting (sellWait: discount a sale for each other own mill one link from selling), off by default: neutral at weight 1 and slightly harmful at 3 in policy mode. Left for search-mode tests and phase 2 tuning | Owner; self-play |
| 2026-12-01 | 30 Nov loan scoring reverted to the game-1 formula after the harness showed it cost 4.5–6 VP a game (three sets of 2000 paired deals). The loan guards and the coal/iron demand discount stay (+1.5 and +3.6 VP). Today's heuristic player now beats the original by +4.1 VP and the 30 Nov one by +6.6 VP | Self-play (harness) |
| 2026-12-01 | Test harness (phase 1) built and validated. Changes are accepted by SPRT; sizes are estimated by fixed-length runs. The page is not republished while the owner's game 3 is in progress | Owner + Claude |
| 2026-12-01 | Owner positions are a held-out check, never a tuning target (avoid overfitting to one player's strategy). Order of work: test harness, then record draws, loan vs pass, simulation budget, cash term, then two-action planning, then weight tuning, then the opponent model | Owner |
| 2026-11-30 | Bot loan limits (borrow only with less than £20 cash, never below income −6) adopted as the rule; the owner has no rule of thumb of their own | Owner; self-play |
| 2026-11-30 | Roxley Cotton Market tiles: 2 players −1, −2, −2, −2, −3, −3, −3, −4; 3 players add 0 and −2; 4 players also add 0 and −1. The community 2-player variant keeps its own set (one −3 fewer, one −2 more) | Owner |
| 2026-11-30 | Page supports 3–4 player Roxley games: player names, round-1 turn order, a turn panel per human, all players in the status bar, board check, review and income chart | Owner request |
| 2026-11-30 | Playout heuristic: Coal Mines and Iron Works that cannot sell their cubes are discounted, more so when the player already has idle cubes. Simulated players under 20 VP fell from 9 to 3 of 80 on the Alternate Map; little change at 4 players | Self-play |
| 2026-11-30 | Roxley 2-player game added alongside the community variant: Full Map, £30, 40 cards (player aid 2-player column: no blue or teal location cards, no Cotton Mill cards; those locations stay buildable), the same 8 Cotton Market tiles. Chosen at setup on the page | Owner request; rulebook + player aid |
| 2026-11-30 | Scotland–Lancaster: canal and rail on the Alternate Map, rail only on the Full Map (both confirmed) | Owner |
| 2026-11-30 | Full Map data taken from the Roxley rulebook's board spread (pages 4–5); confirmed by the owner, with Scotland–Lancaster corrected to rail only (23 of 36 lines allow canals) | Claude, owner's suggestion |
| 2026-11-30 | Bot objective selectable on the page: "Beat the leader" (maximise lead over the strongest opponent, default) or "Maximise own VP" | Owner |
| 2026-11-30 | 3–4 player games use the standard Roxley setup (cards by player-count icon; 1 card per player under the Deck tile in the Canal Era, 2 in the Rail Era); no Birkenhead virtual link; no house rules | Owner |
| 2026-11-30 | Post-game review added to the page and the code (`review.js`): score breakdown, insights, income chart, bot decisions | Owner request |
| 2026-11-30 | Bot loan rules: always the largest amount, only with less than £20 cash, never below income −6 | Owner (£30) + self-play (guards) |
| 2026-11-30 | Bot never passes while a build, sale, link or loan is available, except in the last two Rail rounds | Owner + self-play |
| 2026-11-30 | Game 1 vs owner: bot won 166–149; the whole gap was rail links (62 vs 31) | Game record |
| 2026-11-30 | Link scoring counts flipped tiles only; no linking without presence; own coal mine first on ties; cube-sale money is not spending | Owner |
| 2026-11-30 | Shipyard II is Rail Era only; all level I tiles are Canal Era only | Owner |
| 2026-11-30 | 2-player games use the community variant: Alternate Map, 40-card cog deck, £25, reduced Cotton Market tiles | Owner + Roxley rulebook |

**Open questions**

None at the moment. New questions for the owner go here, and move to the decisions log once answered.

## Rules scope and confirmed decisions

The engine implements the Roxley Brass: Lancashire rules (2018 rulebook) in four setups. Every number was read from the user's copy (photos, player aid, rulebook) and confirmed by the user; the Full Map details are in the checklist above.

| Area | What the engine uses |
| --- | --- |
| Community 2-player | Alternate Map; 40-card cog deck; £25 each; 10 rounds per era; Cotton Market tiles −4, −3, −3, −2, −2, −2, −2, −1 |
| Roxley 2-player | Full Map; 40 cards (player aid 2-player column, no Cotton Mill cards); £30; 10 rounds; tiles −1, −2, −2, −2, −3, −3, −3, −4 |
| Roxley 3-player | Full Map; 54 cards; £30; 9 rounds; the 2-player tiles plus 0 and −2 |
| Roxley 4-player | Full Map; 64 cards; £30; 8 rounds; all 12 tiles |
| Every setup | Hands of 8; 1 card per player under the Deck tile in the Canal Era, 2 per player in the Rail Era; first Canal round is 1 action each; no Birkenhead virtual link; no house rules |
| Alternate Map | 13 locations plus Scotland, Yorkshire, Blackpool and Southport (2 link-VP icons each); 24 lines, 14 allow canals (Scotland–Lancaster included); trade icons at Scotland and Yorkshire; markets of 2 spaces at £2, £3, £4 |
| Full Map | 19 locations plus Scotland, Yorkshire, Blackpool, Southport, Northwich and The Midlands (2 icons each); 36 lines, 23 allow canals, Liverpool–Ellesmere Port canal only, Scotland–Lancaster rail only; trade icons at Scotland, Yorkshire and The Midlands; markets of 2 spaces at £1–£4 |
| Both maps | Markets £5 when empty; Port tiles are also trade icons; Cotton Market track +3, +3, +2, +2, +1, +1, 0, 0, X |
| Era restrictions | All level I tiles are Canal Era only; Shipyard II is Rail Era only; Shipyard 0 can only be removed by Develop |
| Links | 14 per player, returned after Canal Era scoring; canal £3; rail £5 + 1 coal or two rails £15 + 2 coal, each rail needing connected coal after placement |
| Link scoring | 1 VP per flipped tile in each end location, plus printed icons |
| Networks | Linking requires an existing presence; an industry card builds anywhere only when the player has nothing on the board; locations whose cards are out of the deck can still be built in |
| Coal and iron choice | Closest coal first, ties to the player's own mine; iron from the player's own works first |
| Market sales | Cube sale money goes to the owner and does not count as spending for turn order |
| Overbuilding | Own tiles of the same industry freely; the opponent's coal or iron only when no cubes of that type are on the board or in the market |
| Shipyards | Flip on building: income now, VP at era end |
| Loans | Rail Era loans stop once the Deck tile is passed: rounds 1–6 with 2 players, 1–5 with 3, 1–4 with 4 |

Two behaviours are automatic simplifications: income shortfall sells the cheapest unflipped tiles first, and the page cannot yet record a player choosing a different, equally close coal source.

**Map and deck reference** (both maps confirmed by the owner; the code in `data.js` matches)

Building spaces are the same on both maps for the 13 shared locations; "Cotton/Coal" is one space showing both.

| Location | Building spaces | Map |
| --- | --- | --- |
| Barrow-in-Furness | Shipyard, Iron Works | Both |
| Lancaster | Port, Cotton/Port | Both |
| Fleetwood | Port | Both |
| Preston | Cotton/Port, Iron Works, Port | Both |
| Blackburn | Cotton/Coal ×2, Iron Works | Both |
| Burnley | Cotton/Coal ×2 | Both |
| Colne | Cotton ×2 | Both |
| Bury | Cotton/Coal ×2 | Both |
| Wigan | Coal ×2 | Both |
| Bolton | Cotton/Coal ×2, Iron Works | Both |
| Manchester | Cotton/Coal ×3, Iron Works | Both |
| Warrington & Runcorn | Port, Cotton/Coal | Both |
| Liverpool | Port ×3, Shipyard | Both |
| Rochdale | Cotton/Coal ×2, Iron Works | Full only |
| Oldham | Cotton/Coal ×2 | Full only |
| Stockport | Cotton ×2 | Full only |
| Macclesfield | Cotton ×2 | Full only |
| Birkenhead | Shipyard | Full only |
| Ellesmere Port | Port | Full only |

Edge locations, 2 link-VP icons each: Scotland, Yorkshire, Blackpool and Southport on both maps, plus Northwich and The Midlands on the Full Map. Trade icons: Scotland and Yorkshire on both maps, plus The Midlands on the Full Map.

Alternate Map lines (24):

- **Canal and rail (14):** Scotland–Lancaster, Lancaster–Preston, Fleetwood–Preston, Preston–Wigan, Wigan–Liverpool, Wigan–Warrington, Wigan–Blackburn, Blackburn–Burnley, Burnley–Colne, Colne–Yorkshire, Bolton–Bury, Bolton–Manchester, Bury–Manchester, Warrington–Manchester
- **Rail only (10):** Barrow–Lancaster, Blackpool–Preston, Preston–Southport, Preston–Blackburn, Southport–Liverpool, Southport–Wigan, Wigan–Bolton, Blackburn–Bolton, Burnley–Bury, Liverpool–Warrington

Full Map lines (36):

- **Canal and rail (22):** Lancaster–Preston, Fleetwood–Preston, Preston–Wigan, Wigan–Liverpool, Wigan–Blackburn, Wigan–Warrington, Blackburn–Burnley, Burnley–Colne, Colne–Yorkshire, Bolton–Bury, Bolton–Manchester, Bury–Manchester, Rochdale–Yorkshire, Rochdale–Oldham, Oldham–Manchester, Warrington–Manchester, Manchester–Stockport, Stockport–Macclesfield, Macclesfield–The Midlands, Northwich–The Midlands, Ellesmere Port–Northwich, Ellesmere Port–Warrington
- **Rail only (13):** Scotland–Lancaster, Barrow–Lancaster, Blackpool–Preston, Preston–Southport, Preston–Blackburn, Southport–Wigan, Southport–Liverpool, Wigan–Bolton, Blackburn–Bolton, Burnley–Bury, Bury–Rochdale, Liverpool–Warrington, Ellesmere Port–Birkenhead
- **Canal only (1):** Liverpool–Ellesmere Port

Decks:

- **Community 2-player (40, cog cards):** Burnley 2, Colne 2, Barrow 2, Fleetwood 1, Lancaster 2, Blackburn 2, Liverpool 3, Warrington 2, Preston 2, Bolton 2, Wigan 1, Bury 1, Manchester 3; Cotton Mill 5, Coal Mine 4, Port 3, Iron Works 2, Shipyard 1
- **Roxley 2-player (40):** Birkenhead 2, Ellesmere Port 1, Liverpool 3, Warrington 2, Preston 3, Bolton 2, Wigan 2, Bury 1, Manchester 4, Oldham 2, Rochdale 2, Stockport 2, Macclesfield 2; Iron Works 3, Coal Mine 3, Port 3, Shipyard 3
- **Roxley 3-player (54):** Barrow 2, Fleetwood 1, Lancaster 2, Blackburn 2, plus the 2-player locations; Iron Works 3, Coal Mine 4, Port 4, Shipyard 3, Cotton Mill 5
- **Roxley 4-player (64):** as for 3 players plus Burnley 2 and Colne 2, with Lancaster 3, Liverpool 4, Port 5 and Cotton Mill 8

## The engine

The engine is plain JavaScript with no dependencies, so the same code runs in Node for testing and training and in the browser for play. A whole game state is one JSON-compatible object, which makes cloning, saving, undo and export trivial.

**State.** Setup (variant and map), player names, era, round, turn order, current turn index, actions left and the deck size at the start of the round (for the loan cut-off); per player money, income-track space, VP, money spent this round, hand, discards, player mat (tiles left per industry and level) and link tiles left; the board (each building space empty or holding a tile with owner, industry, level, flipped flag and cubes); 24 link slots; coal and iron market counts; the Distant Cotton Market position and face-down tiles; the draw deck and the cards under the deck tile.

**Modules.**

| File | Role |
| --- | --- |
| `data.js` | Static data: both maps, the four setups (decks, money, Cotton Market tiles), tiles, markets, track values |
| `engine.js` | Rules: legal move generation, move application, round and era flow, scoring, for 2–4 players on either map |
| `bot.js` | Hidden-information sampling, heuristic policy, expert play rules, Monte Carlo search with two objectives |
| `describe.js` | Plain-English move explanations for the page |
| `review.js` | Post-game review: exact replay, score breakdown, insights, the bot's decisions |
| `page.html` + `build.js` | Phone page; the build inlines the modules into one file |

**Moves.** A move is one action: `build`, `network`, `develop`, `sell`, `loan` or `pass`, each with the card(s) discarded and its details (location and space; link indices; industries; mill-to-port or mill-to-market pairings; loan amount). `legalMoves(state)` lists every legal move; `applyMove(state, move)` validates it and updates the state, including end of turn, round and era.

**Live games.** The page keeps a state in which unknown cards are the placeholder `U`: every human's hand, the deck and the cards under the deck tile. The user enters the bot's draws and every Distant Cotton Market tile as it is flipped. Moves the user enters are checked against the legal-move list, which keeps the page's board in step with the table.

**Testing.**

- `test.js`: 33 tests: the fiddly rules (market prices, overbuilding, link limits, Cotton Market closure, turn order, loans, era-end cleanup), the bot's expert rules from owner feedback, the review module, and the Full Map and Roxley setups
- `fuzz.js`: random full games for any setup, checking invariants after every move (money never negative, every card accounted for, no empty unflipped mines, Canal Era one-tile-per-location); no violations in any setup
- `live.js <setup>`: 40 full games where the page's hidden-information state is kept in step with a hidden "real" table; all 40 matched exactly for each of the four setups

**Speed.** About 50 complete games per second from the opening position in Node on one core, using a distance cache and a per-call coal-plan memo. Later positions are faster because fewer moves remain.

## The current bot

The bot chooses one action at a time by playing out sampled games to the end and keeping the action with the best average VP margin.

1. **List candidates.** Generate every legal action. Cards for non-build actions and double builds are chosen automatically: discard the card(s) that enable the fewest builds.
2. **Shortlist.** Score every action with the heuristic (below) and keep the top few (the simulation budget ÷ 30, between 4 and 12), plus the best action of each type so no kind of move is dropped unseen.
3. **Sample hidden information.** For each simulation, deal the opponent a random hand from the cards the bot has not seen (all 40, minus its own hand, minus every face-up discard), shuffle the remaining deck and the cards under the deck tile, and shuffle the face-down Distant Cotton Market tiles.
4. **Play out.** Apply the candidate, then play both players to the end of the game with the heuristic policy (best heuristic score plus a little random noise).
5. **Successive halving.** Run a batch of simulations for every candidate, drop the worse half, and repeat until one remains. All candidates in a batch share the same sampled cards, so they are compared on equal luck.

**The heuristic.** Each action gets a VP-equivalent score: tile VP (doubled for level II+ tiles built in the Canal Era, which score in both eras) times the chance it flips, plus income gained times the income rounds left, at £1 ≈ 0.12 VP, minus cost. Flip chances depend on the board: a mill with a sale route, a port near unflipped mills, cubes the market will buy now. Links score the flipped tiles at both ends plus a bonus for giving one of the player's mills a route to market. Loans weigh the cash against the income lost for the rest of the game, plus a bonus when money is low.

**Expert play rules** (bot only; human move lists are unrestricted; each is a switch in `CONFIG` in `bot.js`). Loans are always the largest amount allowed, taken only with less than £20 cash and never below income −6. The bot never passes while a build, sale or link is available, except in the last two Rail rounds; since 1 December a loan alone does not forbid passing, so the search compares the two. A cash term in the heuristic charges 0.5 VP per £ below £6 left after a build, link or develop.

**Objectives**, chosen on the page: "Beat the leader" (the default) maximises the bot's final VP lead over the strongest opponent; "Maximise own VP" ignores the opponents' scores. The choice is recorded with every bot decision.

**Thinking settings on the page:** Fast 150, Normal 400 and Deep 1,200 simulations per action. In a headless desktop browser, Fast took about 4 seconds for the first action of the game. Search runs in a web worker so the page stays responsive.

**Results so far.**

| Match | Games | Result | Scores |
| --- | --- | --- | --- |
| Bot (Fast) vs heuristic player alone | 4 | Bot won 4–0 | Bot 98–150; heuristic 0–60 |
| Bot (Fast) vs bot (Fast) | 6 | — | 75–135 per player, average about 104; winners 98–135 |
| Heuristic player vs itself | 40 | — | Average about 69 per player |
| New bot (expert rules) vs original, paired deals | 8 | 4–4 | Average margin +3.8 VP to the new bot; no collapses |
| Bot (budget 120) vs simulated players, 3 and 4 players | 3 + 3 | Bot won 6–0 | Bot 101–132; best opponent 56–89 |

The search adds a lot on top of its own heuristic, but these samples are small and every opponent shares the bot's blind spots.

**First game against the owner (30 November): the bot won 166–149.** That is above the owner's typical winning score of about 150, so the bot is already competitive. The owner flagged two strategy mistakes from canal round 3. With £2, the bot first proposed passing, then a £10 loan; an expert takes the full £30. Since then, the bot only considers the largest loan, never passes while any other action exists (except in the last two Rail rounds), values cash more, and gives each candidate more simulations on the Fast setting.

## Known limitations

The biggest limit is that every simulated game is played by the hand-written heuristic, so the bot cannot discover plans the heuristic never makes.

- **Weak playout policy.** On its own the heuristic averages about 79 VP on the Alternate Map, 70 with 3 players and 57 with 4. With more players it often collapses, building mills with nowhere to sell once the Cotton Market closes. Long plans, such as building toward Shipyard II, setting up a rail network for the late game, or timing a loan, are poorly valued.
- **One action at a time.** The two actions of a turn are chosen separately, so the bot never plans a pair together (for example, a link that makes the following build legal and cheaper).
- **Generic opponent.** The user is simulated as the same heuristic player, with no inference about their hand from what they play and no memory of their habits.
- **Uniform card guesses.** The opponent's hand is sampled uniformly from unseen cards; a player who keeps a Liverpool card for three rounds probably holds one, and the bot ignores that.
- **Flat search.** The search is a one-level comparison of the bot's options; it does not build a game tree, so it cannot reason "if I do this, they will probably do that".
- **Hand-picked numbers.** The heuristic's weights (money-to-VP rate, flip chances, bonuses) were set by judgment and never tuned.
- **Small budgets.** A phone affords a few hundred simulations per action. The difference between Fast, Normal and Deep has not been measured.
- **Discard choice is fixed.** The card to discard is picked by a rule rather than searched, although keeping the right cards matters in Brass.
- **Engine simplifications.** Income shortfall is resolved automatically, and the page cannot record a player choosing a different, equally close coal mine.

## Lessons from games against the owner

**Game 2, Canal Era (1 December, community 2-player, Normal, "Beat the leader"): the bot's mistakes came mostly from biased simulations, not bad luck.** The owner led 33–22 after the Canal Era. Each flagged decision was rebuilt and re-tested with 300–400 paired simulations, against 24–107 per option at the table.

The owner flagged three things: developing both Port Is but never building a port; two loans down to income −6 with no sales or flips coming; and leaving the Colne Cotton Mill unsold. Their plan (clarified 1 Dec): build the Burnley and Colne mills, connect them to the Distant Cotton Market, then sell both in one Sell action, saving an action and the cash crunch that led to the loans. The risk is the opponent selling to the Cotton Market first and pushing the price down or closing it. The "Expert alternative" column below is my reconstruction of single moves, not the owner's plan; at Canal 2 the bot's second mill matches the plan's first step, and the plan broke down in the moves after it.

| Decision | Bot chose | Expert alternative | Simulated difference (95% range) | Diagnosis |
| --- | --- | --- | --- | --- |
| Canal 2, £13 | Second Cotton Mill I (Burnley), leaving £1 | Canal Colne–Yorkshire (£3), sell next turn | Mill better by 11.1 ± 5.2 VP | Consistent with the owner's two-mills-then-one-sale plan; leaving £1 was the problem, not the mill |
| Canal 3, £1 | £30 loan (the only option the bot rules allowed) | Pass | Pass better by 2.0 ± 3.9 VP | Rule side effect: "no pass while a loan is available" forced a pointless loan |
| Canal 3, £31 | Coal Mine I in Blackburn | Canal Colne–Yorkshire | Mine better by 28.7 ± 3.8 VP | Strong bias: see below |
| Canal 5, £13 | Cotton Mill I (Manchester) | Canal Colne–Yorkshire | Canal better by 2.2 ± 3.2 VP | Coin flip: within simulation noise |

**Findings**

1. **The simulated opponent is too cooperative.** In simulation, the Blackburn coal mine paid off because the simulated owner kept using the bot's coal: the mine flipped and the bot entered the Rail Era at income 7.3 on average. In the real game the owner never used that coal, the mine never flipped, and the bot entered the Rail Era at income 2. The bot is optimising against a weak, predictable imitation of its opponent.
2. **Plans spanning several turns are judged only through that weak imitation.** Mill, then canal, then sale does play out inside the simulations (the bot sells in round 2 after the canal), but the comparison is skewed by how the simulated opponent behaves.
3. **Noise is large.** One simulated game's final margin varies by 20–35 VP (standard deviation). With 24–107 simulations per option, close calls such as Canal 5 are effectively random. Successive halving drops options after as few as 21–24 simulations.
4. **Cash management is missing.** Spending all £25 on two mills left £1: nothing in the bot's scoring values keeping £3 for the canal its mills needed.
5. **The no-pass rule can force a loan.** Twice (Canal 3 and Canal 5) a loan was the only option left, so it was taken without any simulation. Simulation rates pass at least as good.
6. **"Free" develops without a plan.** Developing both Port Is with the owner's free iron looked costless, but no port plan followed.
7. **Record gap.** The move record does not include the bot's card draws (they are only in the text log), so reviews must rebuild the bot's hand from the log.

**Improvement ideas** (not yet implemented; to prioritise with the roadmap)

1. **Better opponent model in simulations.** At minimum the opponent's playout should be the tuned policy (phase 2). Better: score opponent moves by their own outcome with a light search, so the simulated owner stops making the bot's coal mines flip. This is the highest-value fix.
2. **Flagged positions as a check, not a target.** Owner decision: not a tuning target, to avoid overfitting the bot to one player's model of Brass. Kept instead as a held-out check: tuning never sees these positions; after each change we look at whether the bot's choice there moved and why. Mainly useful for catching bugs, like the forced loans.
3. **Plan both actions of a turn together**, for the top few pairs (mill plus canal, loan plus build).
4. **A cash term in the scoring:** value keeping enough money for the next step of a plan (a £3 canal, coal for a build).
5. **Loosen the no-pass rule:** when the only alternative to passing is a loan, let the search compare the two instead of forcing the loan.
6. **Fairer use of the simulation budget:** more simulations before dropping an option, and a "close call" marker on the page when the top options are within the noise.
7. **Record the bot's draws** in the move record.
8. **Action efficiency and turn order** (owner, 1 Dec). One theme covering several habits: one £30 loan rather than several small ones (already a rule), selling several mills in one action, planning both actions of a turn together (item 3) or the second action with the next turn, and above all managing turn order. Turn order goes by money spent, so a player last in a round who spends less than the others goes first in the next: in a 2-player game that is four actions back to back. The bot does not reason about this today. The heuristic has no turn-order term, it picks one action at a time, and its simulated players never aim for a double turn, so the search only sees turn order by accident. Measured 1 Dec (400 heuristic self-play games, Alternate Map): a double turn happens at 49% of round changes, but the winner had more of them in only 98 games against 142 for the loser (160 level). In heuristic play double turns are accidents of spending little, not plans. Plan: (a) report double turns per player in the harness and in the post-game review, so we can see who gets them and what they do with them; (b) give the heuristic a turn-order feature (when last in the round, the value of spending less than the leader's spend this round, weighted by how much the next turn could use), with its weight in `CONFIG` for tuning; (c) search turns, not single actions: pairs of actions as candidates (item 3), with the second action's spend counted against the turn-order target; (d) give the simulated opponent the same feature (item 1), so the bot also learns to deny double turns. Each step measured with the harness against the step before.

**Game 3 (Alternate Map, 1 Dec): owner won 142–133.** Played on the 30 November page, so none of the 1 December changes were in it. The bot used Normal budget and "Beat the leader" in the Canal Era; the owner switched it to "Maximise own VP" for the Rail Era. Export: `fixtures/game3-export.json`.

| Part | Bot | Owner | Note |
| --- | --- | --- | --- |
| Canal Era | 22 | 33 | Lost here: 7 vs 13 link VP, 15 vs 20 tile VP |
| Rail links | 53 | 35 | The bot's strength again (12 of 14 links, three edge links worth 14 VP) |
| Rail tiles | 58 | 69 | Owner's Cotton Mills III–IV and Port IV (39 VP) beat the bot's Shipyard II (18) and Iron Works |
| Money | 0 | 5 | Owner ended with £51 |

Findings:

1. **Coal mines nobody needed.** The bot built three Canal Era coal mines (Blackburn I at Canal 3, Warrington II, Bolton II). None flipped in the Canal Era: at the end the coal market was still full and 6 of their cubes sat unused. Blackburn I was removed unscored at the era change. At Canal 3 the search rated the Blackburn mine +17 VP over the next option. This is the same decision as in the game 2 notes above, not a second case: game 2 is the Canal Era of this game (corrected 2 December). This is the biased simulated opponent (item 1): simulated players use the bot's coal far more than real ones do.
2. **The Colne Cotton Mill I went unsold**. It was built in round 1, Colne–Yorkshire was linked in round 9, and in round 10 the bot preferred Iron Works II in Preston (5 VP in each era) to selling it. The mill was removed at the era change.
3. **Two loans were still forced** by the old no-pass rule (Canal 3 and 5, only option offered). Six loans in all; income 2 entering the Rail Era against the owner's 4.
4. **Turn order: both players took double turns** (bot 6, owner 5; `tools/turn-order-report.mjs`). In the Rail Era they alternated almost every round. The owner's best was Canal 10 → Rail 1, which opened the Rail Era with four links in a row (Burnley–Bury, Burnley–Colne, Colne–Yorkshire, Bury–Manchester). The bot's doubles fell out of its spending, not from a plan; it never chose to spend less in order to go first.
5. **The develop line paid off this time:** Port I ×2 and Shipyard 0/I develops led to Shipyard II in Liverpool (18 VP) and Port II in Fleetwood. Not every develop is aimless; the search needs to tell the two kinds apart (item 3).

The page was republished after this game with the 1 December changes (version 1796191577-e239).

**Game 4 (online, 2 December): the bot won 149–123 against a BoardGameArena opponent, and the known faults did not recur.** The owner entered the bot's moves on the site without deviating, at Deep budget with "Beat the leader", on the page with the 1 December changes. The opponent is probably a novice (site rating 17; the owner's is 28, the top player's 1802), so this is weak evidence of strength. Held-out check only: nothing is tuned on this game. Export: `fixtures/game4-online.json`.

**Replay:** all 76 moves are legal, the score matches the site, and the replayed final state equals the export field by field. It is now a regression test. Breakdown (canal links + canal tiles + rail links + rail tiles + money): bot 8 + 25 + 63 + 52 + 1, opponent 13 + 18 + 18 + 70 + 4. As in game 1, rail links decided it (13 of 14 used against 5).

| Check | Game 1 (won 166–149) | Game 3 (lost 133–142) | Game 4 (won 149–123) |
| --- | --- | --- | --- |
| Bot's Canal Era coal mines built, and never flipped | 3, 0 | 3, 1 (Blackburn) | 1, 0 |
| Bot's Canal Era cotton mills left unsold | 0 | 1 (Colne) | 0 |
| Bot's loans | 4 | 6, of which 2 forced | 3, none forced |
| Bot moves that left it with under £6 | 4 of 37 | 11 of 37 | 3 of 37 |
| Income entering the Rail Era (bot, other player) | 7, 2 | 2, 4 | 11, 8 |

- **Loans:** taken at Canal 2, Rail 2 and Rail 5, each against other real options and each marked a close call.
- **Loan vs pass:** not tested by this game. Pass never appeared among the recorded options.
- **Cash term:** the bot was short of cash far less often than in game 3, as intended, but one game cannot show the term is the cause.
- **Close calls:** 19 of 37 decisions carried the note, about half, so it says little about which ones matter.

**Coal and iron, real opponent against simulated** (from each of the bot's turns to the era end, 300 simulations, same positions). The real opponent used none of the bot's coal or iron all game. The simulations expected 0.40 coal and 0.46 iron cubes per position in the Canal Era, and 0.32 and 0.17 in the Rail Era. With coal charge 0.5 the Canal coal figure falls to 0.31. With coal charge 1 and develop bonus 0.5 it falls to 0.13, but iron rises to 1.38, further from this game. The bot's iron works all sold out to the market when built, so there was no iron to take. This agrees in direction with the coal finding in the "Opponent model plan"; it is one opponent.

**Decisions re-tested** with `tools/eval-position.mjs` (800 paired simulations; the 19 close calls and 3 others; margin of the chosen move over the stronger of the two alternatives re-tested, 95% range). Only Canal 10 comes out worse, and narrowly, by the bot's own simulations, which share the biases above.

| Decision | Chosen | Best alternative | Chosen minus alternative (VP) |
| --- | --- | --- | --- |
| Canal 10 | Develop Port I | £30 loan | −1.6 ± 1.5 |
| Rail 6 | Cotton Mill III Bury | Cotton Mill III Bolton | −1.0 ± 1.1 |
| Rail 2 | £30 loan | Rail Warrington–Manchester | −0.3 ± 1.2 |
| Rail 5 | Rail Preston–Wigan and Preston–Southport | Rail Southport–Wigan and Preston–Southport | −0.2 ± 1.1 |
| Rail 3 (first) | Rail Bury–Manchester and Warrington–Manchester | Rail Preston–Wigan and Blackburn–Bolton | −0.1 ± 1.0 |
| Canal 7 (second) | Canal Lancaster–Preston | Canal Scotland–Lancaster | +0.1 ± 1.9 |
| Rail 3 (second) | Rail Blackburn–Burnley and Blackburn–Bolton | Rail Preston–Wigan and Blackburn–Burnley | +0.5 ± 1.0 |
| Canal 1 | Cotton Mill I Colne | Develop Shipyard 0 twice | +0.8 ± 2.6 |
| Canal 6 (first) | Develop Cotton Mill I twice | Coal Mine II Wigan | +1.5 ± 1.6 |
| Canal 7 (first) | Canal Burnley–Colne | Cotton Mill II Colne | +1.5 ± 1.6 |
| Rail 5 | £30 loan | Develop Shipyard I | +1.5 ± 1.2 |

The other 11 were confirmed, with ranges clear of zero: Canal 2 (develop +5.3 ± 2.4, loan +3.4 ± 2.2), Canal 3 (Colne–Yorkshire +4.1 ± 2.2), Canal 5 (develop +2.3 ± 2.0), Canal 6 (Coal Mine II Wigan +2.8 ± 1.7), Canal 9 (Burnley mill +2.8 ± 1.5), Rail 1 (Wigan–Blackburn +1.8 ± 1.3, Port II Warrington +2.1 ± 1.4), Rail 4 (Burnley mill +2.2 ± 1.1), Rail 8 (develop +2.5 ± 0.3) and Rail 9 (Coal Mine III Bolton +1.8 ± 0.2).

**Looks suspect despite its simulations: developing shipyards it never builds.** The bot developed away four shipyard tiles (Canal 2, Canal 5 twice, Rail 8) and built no shipyard all game. This is the owner's earlier complaint about aimless develops, and a reason to judge the develop bonus by playing strength only.

**Game 5 (online, 3 December): the bot lost 131–158 to a BoardGameArena opponent rated 100.** Deep budget, "Beat the leader". Held-out check only: nothing is tuned on this game. Export: `fixtures/game5-online.json`; the owner's two flagged moves: `fixtures/game5-online-poormoves.json`. All 78 moves are legal, the score and final state match, and it is a regression test. Breakdown (canal links + canal tiles + rail links + rail tiles + money): bot 6 + 28 + 26 + 71 + 0, opponent 11 + 17 + 44 + 86 + 0. Scripts: `results/2026-12-03/game5-*.mjs`.

The owner played something other than the bot's top pick six times (Canal 2, 5, 7, 8, 9 and Rail 7), and flagged the bot's first suggestion in Canal 5 and Rail 6. Those moves are not the bot's.

| Check | Game 4 (won 149–123) | Game 5 (lost 131–158) |
| --- | --- | --- |
| Bot's loans | 3 (£90) | 6 (£180) |
| Bot's income entering the Rail Era | 11 | 4 |
| Bot's rail links used | 13 of 14 | 5 of 14 |
| Bot's passes | 0 | 4 (Rail 8 to 10) |
| Bot's Canal coal mines built, and never flipped | 1, 0 | 1, 1 (Bury) |

- **Cash and income are the likeliest cause.** Income was −6 after the second loan (Canal 4), and the bot reached 4 by the Rail Era. From Rail 1 to Rail 6 it usually had £3–£24 before a move unless it had just borrowed. Loans close after Rail 6. Two of the four passes were the only legal move.
- **The opponent built an income engine the bot did not.** They entered the Rail Era with income 2, then early Rail coal mines and Iron Works IV took them to 12 by Rail 3 and 20 by Rail 8. The bot built no coal mine or iron works in the Rail Era.
- **Unflipped Canal coal again.** Just after the bot built Coal Mine I in Bury, its simulations had it flipping in 55% of cases. It never did; the opponent used none of its coal. Same fault as the Blackburn mine in game 3.
- **The missed Iron Works IV (owner's observation, confirmed).** From Rail 8 the iron market and board were empty, so the bot could have overbuilt the opponent's Iron Works III in Blackburn for £14. It had £2, £6 and £10. Given the missing cash, the play was worth about +28, +26 and +18 VP in Rail 8, 9 and 10. The bot's own top pick in Rail 7 was heading there: developing Cotton Mill IV bought the last iron cube, which emptied the market, and kept £4 more than Port III did. In 68% of its simulations the bot then built Iron Works IV over an opponent's works (after Port III: never). The owner played Port III instead, because the page gives no reason for a develop and Cotton Mill IV looked unsellable.
- **The simulations were far too optimistic early.** The bot expected to win by about 35 in Canal 3 and by 3 one round later.

**Canal 8 sale: sales that flip the same tiles are equal (owner, confirmed).** Swapping which mill used the Liverpool port changed nothing (0.0). The option rated 6.9 VP better sold both mills through the Cotton Market and kept the port unflipped, so it did not flip the same tiles. Most of its gain was a lower score for the simulated opponent (122 against 131), probably because it uses up the Cotton Market. This opponent sold no mills in the Canal Era, so the gain probably did not apply here.

**The single-action search can misjudge a move that leaves developing for later.** In Canal 5 the owner preferred Iron Works II in Bolton, then develop. As a single action the simulations put it 9 to 12 VP behind developing first. Over the whole turn, Iron Works II then develop is level with the bot's top develop then Iron Works II (−0.6 ± 1.3 VP), and 2.9 ± 1.4 behind another order. The simulated player rarely develops, so developing now looks better than it is. This may inflate the gain seen in the step 4 pilot.

**A wider shortlist would not have saved this game.** All 39 decisions were searched again with 24 candidates and 2400 simulations. It picked a different move at 13, and the fresh paired comparison (800 simulations) clearly favoured its pick at 5: Canal 5, 6, 7 and Rail 6, 7. In four of those the move played was the owner's choice or followed a flag, so only Canal 6 (Port II in Warrington over Port II in Liverpool, +4.0 ± 1.5) is a clear miss by the bot's own pick. The loans and most of the other cash decisions were confirmed by the same simulations. If they were mistakes, the error is in the simulations, not in which moves the search looks at.

**Agreed order** (owner, 1 December): build the phase 1 test harness first, so every change is measured with paired, seat-swapped games. Then items 7, 5, 6 and 4 (4 goes in before tuning so tuning can set its weight). Then item 3, then phase 2 weight tuning, then item 1. Changed on 2 December: after item 3 is measured, item 1 comes first (steps 1–2 of the "Opponent model plan"), then its step 4 as the redesigned phase 2. The same anti-overfitting principle applies to the existing expert rules (always £30, no passing while a loan is available): over time they should become choices the search or tuning can make, rather than fixed rules.

**Progress.** Phase 1 test harness built and validated on 1 December (see "Test harness" below). Items 7, 5, 6 and 4 are in the code the same day, plus the ablations of the 30 November changes. Policy-mode results are below; search-mode results are under "Test harness": a small likely gain over the 30 November bot, and no measurable gain from items 5 and 6, sellWait or turn search on their own. Item 3 (two-action turn search) is in the code, switched off: measured on 2 December, no gain (see "Test harness"). Steps 1–2 of the "Opponent model plan" are built and measured (3 December): no measurable gain, both switches off. Next: its step 4 as the redesigned phase 2. Turn search and sellWait are not retested first (owner, 3 December).

**Policy-mode measurements, 1 December** (Alternate Map, heuristic player only, 2000 paired deals each = 4000 games, the default setting against the one named; positive = the default is better; 95% ranges):

| Change tested | Score of default | Final margin | Verdict |
| --- | --- | --- | --- |
| Cash term 0.15/£4 (first guess) vs off | 49.6% \[49.0, 50.3\] | +0.05 VP \[−0.36, +0.46\] | Too weak to matter |
| Cash term 0.5/£6 vs off (two deal sets) | 50.5% and 51.9% | +0.89 \[0.21, 1.58\] and +1.16 \[0.48, 1.83\] | Adopted |
| Cash term 1.0/£8 vs off | 51.3% \[49.9, 52.6\] | +1.40 \[0.56, 2.24\] | Similar to 0.5; left to tuning |
| 30 Nov loan scoring vs game-1 formula | 41.4% and 42.1% (game-1 formula vs 30 Nov, third set: 56.8%) | −5.95 \[−6.97, −4.92\] and −4.95 \[−5.88, −4.03\]; third set +4.51 for the game-1 formula | Reverted to the game-1 formula: the 30 Nov scoring borrows more (5.0 vs 4.3 loans a game) and scores less (80 vs 92 VP in self-play) |
| Coal/iron demand discount vs none | 50.5% \[49.1, 51.9\] | +3.55 \[2.41, 4.69\] | Keep |
| Loan guards (£20, −6) vs rulebook limits | 50.3% \[48.8, 51.8\] | +1.50 \[0.51, 2.49\] | Keep |
| Largest loan only vs any amount | 51.1% \[49.7, 52.6\] | +0.20 \[−0.81, 1.20\] | No measurable effect |
| No-pass rule vs none | 49.8% \[48.3, 51.3\] | +0.36 \[−0.68, 1.40\] | No measurable effect |
| Loan vs pass (item 5) vs old rule | 49.8% \[49.1, 50.6\] | −0.20 \[−0.64, 0.23\] | Neutral here; its point is the search (below) |
| sellWait 1 / 3 vs off | 49.8% / 49.2% | −0.09 / −0.53 \[−0.80, −0.26\] | Off by default |
| Today's player (game-1 loan scoring) vs 30 Nov snapshot / vs original v1 (1000 deals each) | 58.7% \[56.5, 60.9\] / 58.3% \[56.2, 60.4\] | +6.61 \[5.16, 8.06\] / +4.13 \[2.86, 5.41\] | First clear gain of the heuristic player over the original (it was level on 1 Dec morning: 49.5%, −1.7 VP) |

The largest-loan and no-pass rules show no effect on the heuristic player because it rarely chooses small loans or passes anyway. Their effect, good or bad, is in the search, which policy mode cannot measure. Same for the sell-efficiency setting: one-step scoring can hold a sale back, but the policy does not then build the link and sell both mills, so the plan is never completed in simulation.

Rows above the loan-scoring row were measured with the 30 Nov loan scoring switched on; the cash term should be re-checked with the game-1 formula during tuning. Lesson: the 30 Nov loan change was judged by how often simulated players collapsed, not by paired games, and the harness shows it cost about 5 VP. Every heuristic change now goes through the harness first.

**Held-out check: the owner's flagged positions** (Normal search, 3 seeds each, 30 Nov bot vs 1 Dec bot). Game 2, Canal 3, £1: the old bot took the forced loan 3 of 3 times; the new one passes 2 of 3 and marks it a close call, which matches the owner's flag. Game 2, Canal 3, £31: both still build the Blackburn coal mine 3 of 3; that comes from biased simulations (item 1, opponent model), not from these items. Game 2, Canal 2, £13: the old bot built the second Burnley mill (step 1 of the owner's plan); the new one builds Coal Mine I in Burnley 3 of 3, because the cash term now charges for leaving £1. That is a step away from the owner's plan, which is useful to know before tuning sets the cash weight. Game 1, Canal 3: £30 loan 2 of 3, a develop once, both marked close calls.

**Held-out check after the loan-scoring revert** (`node tools/heldout.mjs new`). Game 2, Canal 3, £1: still pass 2 of 3, close call. Canal 3, £31: still the Blackburn coal mine 3 of 3. Game 1, Canal 3: loan, pass and develop once each, all close calls. Game 2, Canal 2, at £13 and at £1: now a develop (Shipyard 0 with Iron Works I or Port I) every time, all close calls. That is the owner's flagged habit ("developing two ports away but never building one") in a new form. The bot is stronger in self-play, but at these positions its options score within the noise of each other, and it settles on developing. That points to item 3 (plan the turn, including what the develop is for) and item 1 (opponent model) rather than another heuristic weight.

### Game 6 (5 December, Max with "Match my score")

Final score as entered 124–165; with the sale the page could not offer, 126–174 (the owner's count was 172 for themselves).

- **Rules engine bug, fixed.** The sell list stopped at 64 plans. In Rail round 9 the owner had four unflipped mills and 647 possible plans, so no four-mill sale was offered. The bot had the same blind spot when it had many mills. The cap is now 4,096 for move lists and none for the legality check; positions with 64 plans or fewer list exactly as before. Only 32 of 44,799 self-play positions had more than 64. The game is a test in `test.js`.
- **Sell picker on the page.** Each unflipped mill gets its own row of choices; a port picked for one mill is not offered to the others.
- **Why the bot did badly.** Its simulations play the owner's side with the fast player, which badly underrates building your own ports to sell your own mills. In Rail rounds 8–9 the owner built Ports III in Warrington and Liverpool; the fast player ranked those moves 155th of 188 and 347th of 389. Its top choice was nearly always to sell at once, into the bot's ports or the distant market. So up to Rail round 7 the simulations expected the owner to finish near 143 VP. They finished on 174, and the bot's expected gap jumped from 4 to 30 VP after one turn. Because "Match my score" depends on predicting the owner's score, it believed the game was close until it was too late. The position models were closer: about −30 for the bot at Rail round 7, against −4 from the simulations and −48 in the end.
- **What follows.** This is the gap the learned shortlist (policy network) is for. Game 6 stays a held-out check: never train or tune on it. Once a policy network exists, check where it ranks these port-building moves.

### Game 7 (5 December, first exam game: full map, Deep with "Beat the leader")

The bot beat a 176-rated online opponent **154–109**. The owner overrode one move. In Canal round 7 the bot wanted to sell 2 of its 3 level I mills: Stockport to its own Warrington port and Macclesfield to the distant market. The owner sold all three, adding Manchester to its Ellesmere Port. The game replays exactly and every move is legal (`fixtures/game7.json`, held out).

- **What the bot expected.** Over 2,000 paired simulations the 3-mill sale ends 1.9 VP worse for the bot (±1.0). It wins the Canal Era: the bot finishes the Canal 4.3 VP higher and the opponent 3.2 lower. It loses more than that in the Rail Era. The 2-mill sale keeps the Manchester mill and the Ellesmere Port unflipped, so in the simulations the bot sells more mills later in the Canal (1.6 against 1.1) and enters the Rail Era with more income (10.5 against 9.7).
- **Caveat.** Those later sales come from the fast player. After the 3-mill sale the obvious answer is to build another port, and the fast player underrates exactly that (game 6). So the simulations may undervalue the owner's sale. Not settled.
- **Owner's view, agreed: the override was right.** The 2-mill plan spends a second sale action on the Manchester mill later. The simulations barely charge for that, because their players use actions poorly: the bot ended its simulations with £29 unspent on average, against £1 in the real game. So the simulations undervalue moves that save an action. A stronger fast player and the position model should both reduce this.

**Decision (owner, 5 December): the model should play every map and player count.** Today it covers the Alternate Map with 2 players only. Plan: one model per setup (full map with 2, 3 and 4 players), each started from fast games and then trained on its own search self-play, as for the Alternate Map. For 3 and 4 players the inputs describe each player against the leader. To be scheduled after the current Alternate Map checks.

### Game 8 (5 December, exam game 2: Alternate Map, Deep with "Beat the leader")

- **Result:** the bot lost 123–132. Held out: never train or tune on it.
- **Coal choice not offered.** In Rail round 1 the owner took both cubes for a double link from the bot's Manchester mine; the page took one from Bolton. In Rail round 4 the owner's Southport–Liverpool link took the bot's last Warrington cube; the page took the owner's own Wigan. Each made a bot mine flip earlier in the real game, so the page under-counted the bot's money: £3 then £2 after Rail 1, £4 from Rail 4 to the end (replay: £16 against £12), matching the owner's count.
- **Fix (owner: publish when tested, during the exam games, since it changes move entry and not the bot; published 5 December as version 1796527698-7102, the bot's choices checked identical to the live page's):** moves may carry `coal` (one 'loc|slot' per cube); the engine accepts only equally close mines (`coalSteps`, checked in `isLegal`); the page asks "Coal from" only when mines tie, and logs the choice. Same in the Python engine (`check_port.py` checks it). Test: game 8 replays to £16 with the owner's choices.
- **Where the bot would have played differently with the right information** (each bot decision re-searched on the page's state and on the corrected one, same two seeds, Deep 1,200): first at Rail round 1, its second action. On the page's state both seeds chose what it played (develop two Cotton Mill II); on the corrected state neither did (one seed a Southport–Liverpool rail, the other a loan). It was already a close call at the table (gap 1.1 VP, 1.2 standard errors). Later, both seeds agreed on a different move at Rail 5 (develop instead of a loan), Rail 7 (a Blackpool–Preston and Southport–Wigan rail instead of the sale and the Iron Works IV) and Rail 8 (develop instead of a coal mine). After the first change the real game would have gone differently, so the later comparisons are only indicative.

### Game 9 (6 December, exam game 3: Alternate Map, Deep with "Beat the leader")

- **Result:** the opponent resigned early; no export, one piece of feedback (`fixtures/game9-feedback.json`, held out).
- **Link order ignored.** Rail round 1, the bot built Preston–Southport, then Preston–Blackburn: the first link could not reach its Blackburn mine yet and bought market coal (£2). The other order takes both cubes from Blackburn, which flips: £2 cheaper and 7 more income spaces. `legalMoves` listed each pair of links once (lower link number first) whenever both links touched the network, so the better order was never offered to the bot or the page. In 100 night-3 games, 298 of 3,850 Rail Era positions (8%) had at least one pair where the order changes where the coal comes from (1,729 missing moves).
- **Fix:** a pair is listed in both orders when the order changes the coal sources (`railCoalSources`), in both engines. The page's link picker prefers the order entered, and double links read "A, then B". This changes the bot's options, unlike the coal-choice fix. Owner, 6 December: publish it now, during the exam games (version 1796574211-95e2). Exam games from game 10 on are played with this fix; earlier ones without it.

### Every map and player count: plan (owner, 6 December)

The owner put this ahead of the policy network. Already in place: the engine, the Python port and Deep play all four setups (Alternate Map 2 players; full map 2, 3 and 4 players), and the page offers them. Missing: the position model (Alternate Map, 2 players only), strength checks for 3–4 players and a board drawing of the full map.

- **Full map, 2 players first:** the model's inputs are board-independent summaries, so the same design is retrained on full-map self-play (one night), then tested against Deep.
- **3–4 players:** new model inputs for several opponents and search changes where one opponent is assumed; a night of self-play per player count; strength checks.
- **Goal with 3–4 players (owner): finish as high as possible** matters more than winning. So the search and the model aim at the expected finishing place, not only the margin over the leader.
- **Order:** full-map 2-player self-play next (instead of the wide-search night); meanwhile the 3–4 player inputs, search objective and a baseline strength check of Deep with 3–4 players. The policy network comes after.

**Full-map 2-player model against Deep (7 December).** Self-play stopped at 749 games (112,430 rows) plus 40,000 fast games; `models/full2p-position1.json`. On held-back games, model plus corrected forecast: 17.86 VP error against 18.32 for the corrected forecast alone. Strength: 1,000 simulations stopping after 4 turns against Deep (1,200, played out), 40 paired deals, 80 games: **52.5% \[40.9, 64.1\], +0.9 VP \[−4.0, +5.9\]: level with Deep**, at a fraction of Deep's time per move. The same habit as on the Alternate Map: more Canal Iron Works (2.25 against 0.96 a game) and fewer in Rail (0.69 against 1.27). Not a gain yet; a second night of self-play with the model (as night 2 did for position2) is the obvious next step.

**Position models on the page (owner, 7 December: no longer waiting for the exam games).** Published as version 1796665482-5cbf. A new **Model** preset between Normal and Deep: 1,000 simulations that stop after 4 turns and ask the setup's position model (`position2` on the Alternate Map, `full2p-position1` on the full map). It appears only for 2-player setups with a model, and uses the model only with "Beat the leader"; otherwise it plays 1,000 simulations to the end. Every other preset is unchanged (the models are bundled but unused unless the page sets `valueTurns`), so exam games played on Deep stay comparable. A first move takes about 1 s against 30–45 s for 1,000 played-out simulations. The release also carries the full-map board drawing and the "Finish high" objective.

**Full-map night 2 (owner, 7 December), queued.** `tools/queue-full2p-night2.sh` waits for the day-7 chain, then: 10 hours of self-play with the full2p-position1 search (half the games against the 150-simulation bot), train `full2p-position2` on both nights, test it against Deep on the same 40 paired deals (80 games), then on 100 new paired deals (200 games). Log: `results/2026-12-08/queue-full2p-night2.log`.

**Queue reordered (owner, 7 December, 21:20).** The full-map night 2 now runs first, overnight; the 3–4 player matches follow it. `tools/queue-swap.sh` (log `results/2026-12-08/queue-swap.log`): full-map self-play (10 hours), train `full2p-position2`, test it against Deep on the same 40 deals; then the 3-player model against Normal (stopped after 25 of 90 games, resumed from them with the harness's new `--resume 1`), the 4-player model against Normal, "Finish high" against "Beat the leader" at 3 and 4 players; last, `full2p-position2` against Deep on 100 new deals. Also done before the stop: 3-player self-play 425 games, 4-player 408 games, all replaying to their saved scores; held-back error of the change in the final gap to each opponent 14.6 VP (3 players, against 21–22 for "no change") and 13.0–13.5 VP (4 players, against 17–18).

**Full-map night 2 and full2p-position2 (8 December).** 915 self-play games, all replaying to their saved scores. `full2p-position2` (both nights, 1,165 games) against Deep on the same 40 deals as `full2p-position1`: **55.0% \[46.0, 64.0\], +1.1 VP \[−4.0, +6.2\]** (position1: 52.5%, +0.9 VP). Still level with Deep; not the jump night 2 gave on the Alternate Map. It enters the Rail Era with more income (6.1 against 4.9) and builds fewer Rail Iron Works (0.80 against 1.25 a game). The 200-game test on new deals runs last in the queue.

**3-player model against Normal (8 December).** `full3p-position1` at 1,000 simulations stopping after 4 turns against Normal (400, played out), both aiming to finish high, 30 deals × 3 seats, 90 games: **won 66.1% \[55.7, 76.6\] (equal = 33.3%), average place 1.46 \[1.31, 1.60\] (equal = 2.0), margin +7.9 VP \[+3.1, +12.7\]**. A clear gain over Normal. Not yet tested against Deep.

**3-player model on the page (owner, 8 December).** Published as version 1796777585-da22: the Model preset now appears for 3 players too, using `full3p-position1` with "Finish high" (pressing Model selects the model's objective: "Beat the leader" with 2 players, "Finish high" with 3–4). The bot's summary line for "Finish high" now shows the finish-high score (up to ±10 per opponent) instead of calling it a VP margin. The 4-player model goes on when its match against Normal is in, if it holds up.

**4-player model against Normal, and on the page (8 December).** `full4p-position1` at 1,000 simulations stopping after 4 turns against Normal (400, played out), both "Finish high", 20 deals × 4 seats, 80 games: **won 55.6% \[44.3, 66.9\] (equal = 25.0%), average place 1.76 \[1.52, 2.00\] (equal = 2.5)**, margin +1.9 VP \[−1.2, +5.0\]. A clear gain on wins and place, smaller than with 3 players. Per the owner's instruction it went on the page as version 1796787923-ffd0: the Model preset now covers every setup. None of the 3–4 player models has been tested against Deep.

**"Finish high" against "Beat the leader" (9 December).** Both at Normal (400, played out), no model; A = "Finish high". 3 players, 90 games: won 33.9% \[23.0, 44.8\] (equal = 33.3%), **average place 1.98 \[1.80, 2.16\]** (equal = 2.0), margin −7.2 VP \[−11.0, −3.4\]. 4 players, 80 games: won 27.5% \[17.7, 37.3\] (equal = 25.0%), **average place 2.27 \[2.05, 2.50\]** (equal = 2.5), margin −7.2 VP \[−10.6, −3.9\]. "Finish high" does not place clearly better with 3 players and leans better with 4 (the range just reaches equal); with both it gives up about 7 VP of margin. The model results above still stand (both sides used "Finish high"), but the goal itself is not yet shown to help. Open question for the owner: test the model with "Finish high" against Normal with "Beat the leader", the choice a player actually makes on the page.

**Queued (owner, 9 December): the model with "Finish high" against Normal with "Beat the leader".** `tools/queue-objective.sh` (log `results/2026-12-09/queue-objective.log`), after the full-map new-deals test: 3 players 30 deals × 3 seats and 4 players 20 deals × 4 seats, on the same deals as the model-vs-Normal matches. If "Finish high" does not hold up, the follow-up is retraining the 3–4 player models for "Beat the leader" (a self-play night per player count).

**`full2p-position2` against Deep on new deals (9 December).** 100 new paired deals (seed 17501), 200 games: **55.5% \[48.8, 62.2\], +2.4 VP \[−1.1, +5.8\]**, average 134 VP. With the 55.0% on the old 40 deals, 280 games in all lean its way, but the range still reaches 50%: level with Deep or slightly better, in about a tenth of the time. `full2p-position1` was only tested on the 80 old-deal games (52.5% \[40.9, 64.1\]), so the two cannot be told apart on these numbers. The page still uses `full2p-position1`; swapping is the owner's call.

**The model with "Finish high" against Normal with "Beat the leader" (9–10 December).** Same deals as the model-vs-Normal matches (A = the model, 1,000 simulations stopping after 4 turns, "Finish high"; B = Normal, 400 played out, "Beat the leader"). 3 players, 90 games: **won 66.1% \[55.7, 76.6\] (equal = 33.3%), average place 1.43 \[1.30, 1.57\] (equal = 2.0)**, margin +5.4 VP \[+1.7, +9.1\]. 4 players, 80 games: **won 53.1% \[44.1, 62.2\] (equal = 25.0%), average place 1.77 \[1.64, 1.90\] (equal = 2.5)**, margin +0.4 VP \[−1.5, +2.3\]. Practically the same as against Normal with "Finish high" (66.1% / 1.46 and 55.6% / 1.76): the model's gain holds whichever goal the other players' bot uses. **"Finish high" holds up for the Model preset, so no retraining for "Beat the leader" is needed;** the page stays as it is.

**`full2p-position2` on the page (owner, 10 December).** Published as version 1796921930-579d: the Model preset on the full map with 2 players now uses `full2p-position2` (`PAGE_MODELS` in `build.js`). Every other setup and preset is unchanged. Checked in Chrome: a first move in about 0.3 s, no errors.

**Next: fit the fast player's scoring to the search's choices (owner, 10 December).** In Model mode the hand-weighted scoring (`quickScore`) picks both sides' moves for the 4 simulated turns and chooses the search's candidate moves, so improving it improves the opponent model too. Plan: (1) split `quickScore` into named parts with weights; (2) for each saved self-play decision, score every legal move part by part and fit the weights so the search's choice ranks highest (seeds 0–1 held back; explored moves left out); (3) report how often the fast player's top pick matches the search, for its own moves and the opponent's, before and after; (4) if it matches better, an overnight harness test of Model with the fitted weights against Model with today's. **Owner: all of this serves both maps and every player count; overnight time goes to gathering training data rather than testing against Deep.** The owner's games stay out of the fitting.

**Step 1 done (10 December).** `quickScore` is now a sum of named parts times weights (`QUICK_DEFAULTS` in `bot.js`, 68 parts). Each part can be weighted separately per era (`c.`/`r.` prefix) and per setup (`setQuickWeights(w, variant)`, like the position models); `CONFIG.quickWeights` overrides them in the harness. A flip's worth is split into its VP and its income parts; coal and iron, and ports by mills in reach, are separate parts. The defaults give the same scores as before (96,690 moves on all four setups, largest difference 4×10⁻¹⁵; identical self-play move sequences) at the same speed. `quickScore(s, m, feats)` also returns each part's value, for the fit. Noticed, not changed: the Rail Era "late develop" penalty starts at round 8, which suits 2 players (10 Rail rounds) but is the last round with 4 players.

**Night 2 for 3 and 4 players (owner, 10 December), running.** `tools/queue-night-3p4p.sh` from the frozen checkout `worktrees/night2-3p4p` (log `results/2026-12-10/queue-night-3p4p.log`): 8 hours of self-play per player count with that setup's position model (Model search, "Finish high"), half the games with one seat at the 150-simulation bot, 5% exploring moves; then `full3p-position2` and `full4p-position2` trained on both nights. The games also serve the scoring fit. The new models are not put on the page without a test.

**Night 2 for 3 and 4 players: result (11 December).** Finished at 01:22. 3 players: 612 games (182,727 rows), 4 players: 656 games (306,596 rows), all replaying to their saved scores. `full3p-position2` and `full4p-position2` are trained on both nights. On the same held-back positions, error of the predicted final margin, position1 → position2: 3 players 14.56 → 14.41 (night-1 games), 15.90 → 15.47 (night-2 games; paired difference in squared error per game −13.8 ± 7.8); 4 players 12.99 → 12.86 and 14.18 → 13.91 (−7.3 ± 4.2). Small but real gains, mostly late Canal and early Rail. Not on the page yet: the owner decides whether a short match comes first.

**3- and 4-player position2 against position1 (owner, 19 December).** Owner's rule, set before the match: swap only if position2 is level or better. Both sides used the page's Model preset (1,000 simulations, 4 turns, "Finish high"), new deals; A = one position2 seat, B = the other seats. 3 players, 30 deals (90 games): A score 44.4% \[35.5, 53.4\] (equal 33.3%), average place 1.79 \[1.65, 1.93\] (equal 2.0). 4 players, 20 deals (80 games): A score 33.8% \[23.7, 43.8\] (equal 25%), place 2.17 \[1.95, 2.39\] (equal 2.5). The margins (−3.2 and −7.7 VP) are against the best of the other seats, so negative even between equals. Position2 is better at both: `full3p-position2` and `full4p-position2` are in `PAGE_MODELS` (commit c68e039). The page republish waits for the owner's go-ahead.

**Learned move scorer, first version (owner, 19 December).** A small network scores each move the bot could make, trained to pick the search's move (softmax over the moves at each decision). Inputs: the position-model inputs before the move, how they change after it (`policy.js`; the move is played on one fixed determinization), quickScore's parts and total. Rows: `tools/quick-data.mjs --after 1`; training: `tools/policy-train.py`; `tools/policy-check.mjs` confirms the JavaScript features match the training rows. 3 players, 17,498 held-back decisions (main seat, about 48 moves each), search's move in the top N:

| | Top 1 | Top 4 | Top 8 | Top 12 | Top 16 | Top 24 |
|---|---|---|---|---|---|---|
| Learned scorer | 37.6% | 72.5% | 89.1% | 95.5% | 98.1% | 99.4% |
| quickScore | 36.1% | 67.0% | 81.9% | 93.5% | 95.8% | 97.5% |

Better than quickScore at every depth, but a small step: its top 16 holds the search's move about as often as quickScore's top 24. Adding what each move is (place, industry, level, links, sale route, card: `--codes 1`) changed nothing (validation loss 2.069 against 2.071). Training levels off within about 10 epochs. The limit is the labels, not the inputs: each decision gives only the search's single pick, the search only ever chose among quickScore's shortlist, and near-ties count as plain errors.

**Plan to improve it (owner, 19 December), from published methods.** (1) Soft labels: `collect-games.mjs` now saves every candidate the search compared (`alts`: index in the bot's move list, mean, simulations), as AlphaZero trains on the search's spread over moves. (2) Gumbel root search (Danihelka et al. 2022): candidates drawn from the scorer's probabilities with Gumbel noise, then successive halving on gumbel + logit + scaled value. In `bot.js` behind `CONFIG.gumbel` (number of moves drawn; 0 = off, the default), with `setMoveScorer` and harness `--policy-a/-b`. (3) Expert Iteration (Anthony, Tian & Barber 2017): nights of self-play with the scorer-guided search, retrain, repeat. Running: 3 players, Model + Gumbel 16 with `full3p-policy1` against Model, 30 deals (90 games), seed 19301 (`tools/queue-gumbel.sh`).

**Gumbel test and the other three scorers (20 December).** Gumbel 16 with `full3p-policy1` against Model, 3 players, 30 deals (90 games): A score 32.8% [24.7, 40.8] (equal 33.3%), place 1.96 [1.83, 2.08] (equal 2.0), margin −6.8 VP [−11.2, −2.5]. No gain, so `CONFIG.gumbel` stays off. Scorers for the other setups (held back, main seat, search's move in the scorer's top k; quickScore in brackets): full-4p top 1 40.9% (36.0), top 12 96.4% (94.3), top 24 99.7% (97.9); full-2p top 1 37.0% (35.8), top 12 95.8% (90.3), top 24 99.6% (95.5); alt-2p top 1 42.1% (36.8), top 12 95.1% (94.4), top 24 99.5% (97.8). Copied to `models/policy/`. Public page republished 19 Dec (owner OK): the 3p and 4p Model preset now uses position2. Running (night of 20 Dec): Expert Iteration night 1, self-play on all four setups with the page models, 3.5 hours each, saving every candidate's search mean and count (`tools/queue-night4.sh`; games in `data/selfplay/night4.jsonl` and `full{2,3,4}p-night3.jsonl`).

**Soft labels and the scorer shortlist (21 December).** Expert Iteration night 1 (20-21 Dec, `tools/queue-night4.sh`): 491 / 300 / 277 / 318 games (alt-2p / full-2p / 3p / 4p), all replayed to their saved scores, 21-35 thousand decisions per setup, each with the search's mean and simulations for about 11 compared moves. `quick-data.mjs` now exports these (`.am`/`.an`); `policy-train.py` takes several exports and fits, where present, each compared move's share of the simulations (AlphaZero's target), elsewhere the chosen move. Scorers trained on all earlier games plus night 1: `alt2p-policy2`, `full2p-policy2`, `full3p-policy3`, `full4p-policy2`. Held back, main seat, new games only (search's move in the top 1 / top 12; quickScore in brackets): alt-2p 40.8% / 94.7% (35.8 / 94.1), full-2p 36.9% / 93.8% (35.6 / 90.9), 3p 40.7% / 95.0% (33.8 / 95.7), 4p 43.4% / 96.3% (34.7 / 95.3). New switch `CONFIG.scorerShortlist` (off): the scorer, not quickScore, picks the moves the search compares. Running (21 Dec, `tools/queue-scorer.sh`, fixed in advance): on each setup, Model + scorer shortlist against Model, 1,000 simulations each; alt-2p and full-2p 50 deals (100 games), 3p 30 deals (90), 4p 20 deals (80). Then Expert Iteration night 2 (`tools/queue-night5.sh`, same settings as night 1).

**Scorer matches: result (21 December).** Model + scorer shortlist against Model (`tools/queue-scorer.sh`): alt-2p 52.0% [43.3, 60.7], +1.5 VP (50 deals); full-2p 45.5% [38.1, 52.9], −0.8 VP (50 deals); 3p score 44.4% (equal 33.3%), **place 1.79 [1.64, 1.95]** (equal 2.0), 30 deals; 4p score 28.7% (equal 25%), place 2.32 [2.10, 2.53] (equal 2.5), 20 deals. Better at 3 players; probably better at 4 (interval reaches equal); level with 2. `CONFIG.scorerShortlist` stays off until the owner decides about the page.

**Ideas from AlphaBurgundy (21 December).** The owner pointed to a similar project for *The Castles of Burgundy* (tabletopzero.com: "Building AlphaBurgundy" and "How much of Castles of Burgundy is actually dice luck?"). It converged on our design (shortlist, races on shared random futures, sequential halving, a short horizon, a learned evaluator) and reports lessons that apply here. Adopted now: (1) match reports also give a **squashed lead**, 100 / (1 + e^(−margin/10)), and the score in close games (|margin| ≤ 10 VP), because raw VP rewards blowouts (`tools/harness.mjs`, `tools/sum.mjs`); (2) a **luck-floor study** (`tools/luck-skill.py`): games with the same bot in every seat give the spread of the margin from luck alone, and every tested change is expressed in those units. Results: margin SD 24.5 VP (alt-2p, 5,796 games), 24.6 (full-2p), 22.2 (3p), 18.2 (4p); seat win rates 50.0/50.0, 48.1/51.9, 33.4/31.4/35.3, 26.6/26.7/24.5/22.3%. The position model's first gain was 0.83 SD; most later changes are 0.1–0.3 SD. Finding: a paired deal's average swings about as much as two independent games (for example Deep, 24 vs 12 moves: one game 22.3 VP, deal average 15.2 VP, 22.3/√2 = 15.8), so seat rotation keeps seat order fair but cancels little card luck; deciding needs a few hundred games. Proposed next tests (their lessons; not run yet): (a) a longer shortlist ranked by the scorer, since the scorer's top 24 holds the search's choice 99.5% of the time (their biggest search gain came from ranking many more candidates with the learned model); (b) train the position model on the positions it actually judges (4 turns into an imagined game, played by the fast player), not on search-game positions (their evaluator gained 7 VP from this); (c) blend the model with a hand-written evaluation at the leaf (they use 90/10).

**Public repository and site (21 December, owner).** Public GitHub repository https://github.com/saxenadm/brass-bot with a fresh history (one commit, authored with the GitHub noreply address) and a project site at https://saxenadm.github.io/brass-bot/ (`docs/index.html`, data from `tools/site-data.py`: aggregates only). Left out: model weights, self-play data, results, the owner's games (`fixtures/`; the tests built from them skip), the rulebooks and board pictures, and the private working notes. `tools/public-export.sh <dir>` builds the public copy (generic paths, private dashboard link removed, checks run); to update, export over the clone and push.

**Page and licence (21 December, owner).** The phone page's 3-player Model preset now picks its shortlist with the move scorer (`full3p-policy3`, `CONFIG.scorerShortlist` sent by the page for Model; `PAGE_SCORERS` in `build.js`); republished as version 1797890823-a3e9. Other setups unchanged. The public repository is under the MIT License; the project site was restyled (soot, brass, copper and verdigris; Playfair Display, Oswald, Source Serif 4).

**Step 2: fitting the weights does not help (10 December).** `tools/quick-data.mjs` replays saved self-play games and, at every searched move, scores every move the bot could make part by part; `tools/quick-fit.py` fits the weights per setup (softmax over the moves, pulled toward today's weights, held-back seeds 0–1 only scored). Data: Alternate Map night 2 + 3 (every second decision, 160,206 decisions), full map 2 players both nights (117,874), 3 players night 1 (40,469), 4 players night 1 (45,675). Held-back results, main seat, today's weights → fitted:

| Setup | Top pick = search | Search's move in top 12 | Fast player (with its noise) picks it |
| --- | --- | --- | --- |
| Alternate Map | 34.5% → 31.1% | 94.1% → 90.5% | 26.5% → 26.2% |
| Full map, 2 players | 35.8% → 32.9% | 90.3% → 89.1% | 27.7% → 27.2% |
| 3 players | 37.4% → 36.6% | 91.9% → 92.8% | 28.6% → 29.5% |
| 4 players | 38.2% → 38.4% | 93.1% → 94.3% | 29.2% → 31.0% |

The fit improves the probabilities a little but not the choices. Fitting over the search's shortlist only is worse: the shortlist was picked by today's weights, so the fit learns nothing about the other moves (search's move in the top 12 fell from 90% to 71%). The few changes every setup agrees on: Rail links cost much more per link (−0.6 → about −5 to −7) but are worth more per tile they reach (1 → about 3.5–4.4); Canal Era develops are discounted more (−0.8 → about −4.4), except removing level I tiles.

**Why: the search is very repeatable, and neither the scoring nor one move of the position model sees what it sees.** Running the search again on 150 held-back full-map positions with another random seed picks the same move 89.3% of the time (`tools/search-repeat.mjs`), against 29% for quickScore's top move. "Play the move, then ask the position model" (`bot.oneStep`) picks the search's move 25% of the time on both 2-player maps (400 positions each, `tools/onestep-agree.mjs`; its top 4 hold it 47%); the model's best of quickScore's top 12, 31–32%. The search's choice comes from its 4-turn look-ahead, which no reweighting of today's parts reproduces. **Conclusion: no fitted weights go into the bot.** The next step for a better fast player is a learned move scorer (roadmap item 6, a policy network): a small network that scores each move from the position after it plus the move's parts, trained on the same rows to pick the search's move, with 89% as the ceiling.

**Game 10 (9 December): first Model exam game.** Alternate Map, 2 players, Model preset with "Beat the leader" for all 37 bot decisions, top pick every time. **Bot won 163–150**; the whole gap is Rail links (+22: the bot used 14 of 14 rail links, the owner 9). Fixture `fixtures/game10.json`, held out: never train or tune on it.

- **Owner's feedback:** the last Port build (Port III in Liverpool) gained nothing; Rail Colne–Yorkshire instead would have scored 2 more.
- **Check:** the game ends after the bot's last turn, so every two-action sequence was scored exactly (587 sequences). None beats the 163–150 played. The port did score nothing, as the owner says (an unflipped port scores 0), but it cost no VP either: the money left counts 1 VP per £10, and £31 and £37 both give 3. Colne–Yorkshire was not available: the bot had one link tile left (13 of 14 already on the board), and it needed that one for Burnley–Colne to reach Colne at all. Doing both links would have taken a 15th tile.
- **Result:** no engine or bot fault. Possible refinement, not needed for score: on the last turn, among moves of equal value, prefer the one that keeps more money (the final tie-break after VP and income).

## Test harness

**The harness works, and its first real measurement shows that last week's heuristic changes reduced collapses without making the simulated player stronger.** It is `tools/harness.mjs` (roadmap phase 1, built 1 December).

**How it works.** It plays bot A against bot B on the same deals once per seat rotation (A in seat 0, then seat 1; with 3–4 players, A in each seat with B in the others), with shared random numbers, so card luck cancels. Games run on every CPU core and each is saved as a line of JSON. The summary gives A's score (win 1, tie ½), an Elo estimate for 2 players, and A's VP margin over the best other player, each with a 95% range over deals. An optional sequential test (SPRT) stops as soon as the answer is clear. Modes: policy (the fast heuristic player, about 100 games a second here) or search (the full bot, minutes per game at table budgets).

| Check | Games | Result | Verdict |
| --- | --- | --- | --- |
| Identical bots, random numbers not shared | 1,200 | Score 50.2% \[47.2, 53.1\]; margin −0.5 VP \[−2.4, +1.5\] | No false difference |
| Identical bots with the SPRT \[0, 10 Elo\] | 3,102 | Stopped: "no gain" | Correct decision |
| Full bot (budget 60) vs the heuristic player alone | 12 | 12 wins; margin +77 VP \[+45, +109\] | Real gap detected at once |
| Current heuristic player vs the original (game 1), fixed length | 6,000 | Score 49.5% \[48.3, 50.8\]; margin −1.7 VP \[−2.6, −0.8\] | No gain; slightly worse margin |

**Rule learned:** use the SPRT to decide and fixed-length runs to estimate. A run stopped early stops when one side happens to look good or bad, so its final estimate is skewed: identical bots showed −1.6 VP at the moment the SPRT stopped.

**Cost of testing the full bot.** On this 2-core machine, the full bot at budget 60 against the heuristic player takes about 20 seconds a game; full bot against full bot at budget 150 takes several minutes a game. Tests of search changes (items 3, 5, 6) need hundreds of games, so they are overnight jobs on a laptop with more cores. Heuristic changes (item 4, phase 2 tuning) can be tested in minutes in policy mode.

**Per-side settings.** `--cfg-a` / `--cfg-b` take JSON that overrides the bot's `CONFIG` for that side only (each side loads its own copy of the module). Unknown keys are refused, so a typo cannot silently test nothing. `snapshots/bot-2026-11-30.js` is the bot before the 1 December changes; `tools/sum.mjs` prints a one-line summary of any results file.

**Overnight runs for the search-mode questions** (laptop, set `--threads` to your core count; each stops early when the SPRT decides). These test what policy mode cannot: loan vs pass, the new budget split and the sell-efficiency setting inside the full search.

```
# 1. Today's bot vs 30 Nov, full search at Fast budget
node tools/harness.mjs --a bot.js --b snapshots/bot-2026-11-30.js --mode search --budget 150 --sprt 0,20 --deals 300 --threads 8 --out results/search-new-vs-1130.jsonl
# 2. Loan vs pass (item 5) on/off inside the search
node tools/harness.mjs --a bot.js --b bot.js --cfg-b '{"loanVsPass":false}' --mode search --budget 150 --sprt 0,15 --deals 300 --threads 8 --out results/search-loanvspass.jsonl
# 3. Budget split (item 6): at least 20 simulations per candidate vs a wider shortlist with 5
node tools/harness.mjs --a bot.js --b bot.js --cfg-b '{"minSims":5}' --mode search --budget 150 --sprt 0,15 --deals 300 --threads 8 --out results/search-minsims.jsonl
# 4. Owner's two-mill plan: sell-efficiency setting on vs off inside the search
node tools/harness.mjs --a bot.js --b bot.js --cfg-a '{"sellWait":1}' --mode search --budget 150 --sprt 0,15 --deals 300 --threads 8 --out results/search-sellwait1.jsonl
```

**Search-mode results, 2 December** (budget 150, 300 paired deals = 600 games each, 95% ranges; positive margin = A is better). None of the five reached an SPRT decision before the 300-deal limit.

| Run | A's score | A's margin (VP) | Verdict |
| --- | --- | --- | --- |
| 1. Today's bot (A) vs 30 Nov | 52.3% \[48.5, 56.1\] | +2.0 \[+0.1, +3.9\] | Probably slightly better; not shown on wins |
| 2. Loan vs pass on (A) vs off | 49.3% \[45.7, 53.0\] | 0.0 \[−1.8, +1.8\] | No measurable effect |
| 3. At least 20 simulations per candidate (A, current) vs 5 | 47.9% \[43.7, 52.1\] | −1.7 \[−3.7, +0.3\] | No sign that the current setting helps; it may be slightly worse |
| 4. sellWait on (A) vs off | 51.2% \[48.2, 54.3\] | +1.2 \[−0.4, +2.7\] | Leans positive, not shown; stays off, retest after the opponent model work |
| 5. Turn search (8a) on (A) vs off | 49.7% \[45.7, 53.6\] | −0.2 \[−2.2, +1.8\] | No gain; stays off (owner), retest after the opponent model work |

At budget 150, run 3 compares a base shortlist of 4 moves (current) with one of 8. Six hundred games fix the score only to about ±4 points, so these results rule out large effects, not small ones. No setting has been changed because of them.

**Status, 2 December, 14:07.** All five runs are finished. Files: `results/2026-12-01/search-*.jsonl` and `results/2026-12-02/search-turnsearch.jsonl`.

**Turn search (item 3, also called 8a), measured 2 December: no gain.** With two actions left, the search compares pairs of actions: the 6 best first actions with up to 3 continuations each, plus the best of each remaining type, at the same simulation budget. Pairs that reach the same position are kept once. Only the first action is played; the second is searched again, because a sale can reveal Cotton Market tiles. Settings in `CONFIG`: `turnSearch` (off), `turnFirsts` 6, `turnSeconds` 3. The code is merged into main, switched off; it was written (0b0263e) on branch `turn-search`, in the worktree `~/dev/brass-bot-turns`. With the switch off it made the same choice as the current bot at 38 of 38 positions. Known risk: at budget 150 some pairs are dropped after only 2 simulations, so a narrower shortlist may do better.

```
# 5. Turn search on vs off (run from the turn-search worktree)
node tools/harness.mjs --a bot.js --b bot.js --cfg-a '{"turnSearch":true}' --mode search --budget 150 --sprt 0,20 --deals 300 --threads 6 --out results/2026-12-02/search-turnsearch.jsonl
```

## Opponent model plan

**Adopted by the owner, 2 December:** fix how the bot's simulations play out before tuning any scoring weight. It comes from a separate Claude session; Claude Code checked it against the code and the papers' abstracts.

**Why.** Neither the loan-vs-pass rule nor the budget split made a measurable difference in the search. The clearest error in the owner's games is the Blackburn coal mine the search rated +17 VP in game 3 (one case, not two: game 2 is the Canal Era of game 3). That points at the simulations, not at any one weight.

**The opponent model and the tuning weights are the same thing.** The simulated opponent is the bot's own fast player (`policyMove`), so tuning its weights also changes the opponent. The real decision is what to tune that player for. Winning more is the obvious target but not necessarily the right one: Silver & Tesauro (below) note that a stronger simulation policy can lead to a weaker Monte-Carlo search, and tune for balanced simulations instead. Here the goal is simulations that rate moves without systematic error: no phantom +17 for a coal mine nobody will use.

**Steps, cheapest first, each measured with the harness**

1. **Measure the error first.** Two numbers: how much of the bot's own coal and iron the simulated opponent uses, compared with search-vs-search games and the owner's game 3 (a check only, never a tuning target; game 1's export lacks the bot's hand, so it cannot be simulated); and the Blackburn mine's simulated advantage at its game 3 position, re-run with each candidate opponent.
2. **Make the simulated opponent self-interested.** `quickScore` ignores what using the bot's coal or iron gives the bot: the mine flips and the bot gains VP and income. (It already subtracts something when a sale flips the other player's port.) Subtract what a move gives the other player, behind a switch that applies to the opponent only, so the bot's own simulated play does not change.
3. **Give the simulated opponent a little lookahead.** For example, compare its top 2–3 moves by the whole two-action turn. Estimated cost: each simulation about 2–3 times slower, so measure what it buys.
4. **Learn the fast player from the bot's own search** (Expert Iteration). Record the search bot's decisions at Normal or Deep budget in self-play, fit the fast player's weights to predict them, and use that player for both sides. Phase 2 tuning becomes "imitate strong play" instead of "win games against yourself". It models a strong player, not the owner, so it does not overfit to one style, and it can be repeated. Two cautions: the search being imitated shares today's coal bias, so steps 1–2 come first; and a better imitator is not automatically a better simulation player, so judge it in search mode.
5. **Later:** infer the opponent's hand from what they discard and play, instead of guessing uniformly from the unseen cards. For 3–4 players, look at how other games handle several opponents (Best-Reply Search, below).

**Step 1 results, 2 December: the simulations overrate early coal mines, and underrate Canal Era iron works by much more.** For each mine or works a search bot built that still had cubes on it, 200 simulations from just after the build were compared with what happened in the game (80 search-vs-search games, budget 150; `tools/mine-check.mjs`). With the fast player on both sides the tool shows no gap, so it adds no bias of its own.

| Built tile | Tiles | Flips before era end: simulated | Real | Difference | Cubes the opponent uses: simulated vs real |
| --- | --- | --- | --- | --- | --- |
| Coal Mines, Canal Era | 296 | 38% | 28% | +9 points \[+5, +14\] | 0.70 vs 0.48 |
| of which built in rounds 1–4 | 123 | 60% | 50% | +10 points \[+2, +18\] | 1.00 vs 0.70 |
| Iron Works, Canal Era | 150 | 20% | 77% | −56 points \[−64, −49\] | 0.37 vs 0.91 |
| Coal Mines, Rail Era | 144 | 94% | 90% | +4 points \[+1, +7\] | 0.97 vs 0.96 |
| Iron Works, Rail Era | 110 | 89% | 94% | −5 points \[−9, −1\] | 1.26 vs 1.54 |

- **Likely cause of the iron error: the fast player hardly develops.** In the first 38 of these deals the search bots made 5.8 develop actions a game in the Canal Era (both players together); the fast player alone made 1.9. Developing uses iron, so simulated iron works sit unused.
- **The Blackburn mine (game 3):** 14.7 ± 1.3 VP ahead of the next option over 2,000 paired simulations. It flips in 87% of simulations; in the real game it never did.
- **Consequence for step 2:** charge the simulated opponent for using the bot's coal only. Charging for iron as well would make the larger error worse.
- **Caution:** "real" here means search-vs-search games, and the search may develop too much because its own simulations rarely do. The owner has flagged aimless develops. Step 4 would copy that habit, so any change to developing must be judged by playing strength, not by matching these numbers.

**Step 2, 2 December: two changes built, both off by default, no measurable gain in search mode.** `oppCoalCharge` charges the simulated opponent for using the bot's coal (a share of the mine's flip value; 2 players only). `developCanal` adds a bonus per tile developed in the Canal Era to the fast player's scoring, for both sides. With both off, 292 of 292 searches match the old bot exactly. The same 80 games re-simulated with each setting:

| Setting | Early coal mines flip (real 50%) | Canal iron works flip (real 77%) | Blackburn mine vs next option |
| --- | --- | --- | --- |
| Current bot | 60% | 21% | +15.0 ± 1.9 VP |
| Coal charge 0.5 | 52% | 21% | +10.9 ± 1.8 VP |
| Coal charge 1 | 44% | 22% | +11.0 ± 1.8 VP |
| Coal charge 2 | 37% | 22% | +10.1 ± 1.8 VP |
| Develop bonus 0.5 | 66% | 58% | +14.3 ± 2.1 VP |
| Coal charge 1 and develop bonus 0.5 | 55% | 60% | +9.8 ± 2.1 VP |

- **The coal charge fixes the average error but only about a third of the Blackburn one.** That position still favours the mine by about 10 VP, so opponent coal use is not the whole explanation there.
- **The develop bonus makes the fast player stronger by itself:** 58.3% \[56.8, 59.8\], +3.9 VP \[+3.0, +4.8\] against the current one (policy mode, 2,000 paired deals). Policy-mode gains have shrunk inside the search before.
- **Measured overnight, 2–3 December, one after another** (search mode, budget 150, up to 300 deals, each against the current bot): coal charge 0.5; develop bonus 0.5; coal charge 1 with develop bonus 0.5. Results are in the table below and in `results/2026-12-02/`; the code is on branch `opponent-model`, run from the frozen checkout `~/dev/brass-bot-runs`.

**Strength runs, 600 games each (300 paired deals), against the current bot:**

| Setting | Score | Margin (VP) |
| --- | --- | --- |
| Coal charge 0.5 | 48.7% \[45.0, 52.3\] | −0.7 \[−2.5, +1.1\] |
| Develop bonus 0.5 | 49.1% \[45.2, 52.9\] | +0.3 \[−1.7, +2.4\] |
| Coal charge 1 and develop bonus 0.5 | 50.2% \[46.2, 54.1\] | −1.0 \[−3.1, +1.0\] |

None shows a gain, and every range includes zero; effects of 1–2 VP either way cannot be ruled out. The develop bonus's +3.9 VP in policy mode did not carry over to the search. A simulated opponent that matches these averages better has not, so far, made the bot play better. Both switches stay off unless the owner decides otherwise.

**Step 4 plan: collecting the training data (3 December, replaced the same day by the position model plan below).** A pilot on 72 positions from saved search-vs-search games (one per game, or close to it; none of the owner's games) set the choices below. Scripts and raw results: `results/2026-12-03/`.

| Simulations per search | Seconds per search (one core) | Same move picked with another seed | Fast player's top move is the pick |
| --- | --- | --- | --- |
| 150 (harness) | 1.4 | 60% | 26% |
| 600 | 5.3 | 71% | 24% |
| 1200 | 10.9 | 83% | 18% |

- **A 150-simulation pick is too noisy to learn from.** Two searches of the same position agree 60% of the time. Label with strong searches, and record how good every candidate looked, not only the one picked.
- **The search's shortlist hides good moves.** It only simulates the moves the fast player ranks highest (12 at 1200 simulations, plus the best of each type). With 24 candidates and 2400 simulations it chose a move ranked 13th or lower in 33 of 72 positions. In the 38 positions where the wide and usual picks differ, fresh paired simulations (800 each) put the wide pick 4.2 ± 1.2 VP ahead: clearly better in 27, clearly worse in 1.
- **Most of those hidden moves are develops** (21 of the 32 re-tested picks from outside the top 12), often removing Port I. These are the bot's own simulations, whose fast player hardly develops, and the owner has flagged aimless develops. So the gain may be partly an illusion, and the data would teach it.

**Check first, before collecting:** does a wider shortlist win games? Add a `shortlist` switch and play 24 candidates against 12, both at 1200 simulations, 100 paired deals (200 games, about 7–8 hours). If the simulated gain is real it should be large enough to show in 200 games. If it wins, the bot improves at once and the labels can be trusted more. If it does not, the simulations overrate developing, and that has to be fixed or down-weighted before step 4 copies it.

**Then collect:**

1. **Positions:** search-vs-search self-play at 150 simulations, about 12 positions a game chosen at random across both eras. The 80 saved games come first, since they cost nothing to play. The owner's games are never used.
2. **Labels:** each position searched with 24 candidates and 2400 simulations (about 21 seconds). Save the game's seed and moves, and for each candidate its number of simulations, mean and spread. Features are computed later by replaying, so the fast player can be changed without collecting again.
3. **Size:** about 400 games, 4,800 positions, roughly 7 hours on the Mac. The fast player has a few dozen weights, so this should be plenty; a learning curve will show if it is not.
4. **Split by game:** 80% to fit, 20% held back, so positions from one game never sit on both sides.

**Fit and judge:** rewrite `quickScore` as features times weights, with today's weights reproducing today's scores exactly. Fit the weights to the differences between candidates within a position, trusting well-simulated candidates more. Check on the held-back games (VP lost by the fast player's top move; how often the best move makes the shortlist) and count develops. The verdict is strength only: 600 full-search games against the current bot.

**Result (3 December): 24 candidates beat 12.** Over 200 games at 1200 simulations each, the wider list scored 63.5% (95% range 57.1 to 69.9; 126 wins, 2 draws, 72 losses), with a margin of +6.3 VP (+3.3 to +9.3) and an average of 126 VP against 119. The length was fixed in advance. So at least part of the gain the pilot saw in simulations is real. It was measured only at 1200 simulations (Deep on the page) and only against the bot itself; at 150 or 400 simulations a wider list leaves few simulations per candidate and is untested. Switched on for Deep only, and the page republished (owner, 3 December).

**Money check (3 December): the simulations are not especially optimistic about loans.** `tools/money-check.mjs` compared 100 simulations with what really happened, right after loans and at similar moments when the bot could have borrowed but did not (80 saved search-vs-search games; the self-check with the fast player on both sides shows no margin gap).

| Point | Final margin: simulated minus real (VP) | Later income collected: simulated minus real (£) |
| --- | --- | --- |
| After a Canal Era loan | +4.5 \[+3.0, +6.0\] | −4 \[−9, +1\] |
| Canal Era baseline, no loan | +3.7 \[+2.0, +5.3\] | −13 \[−17, −8\] |
| After a Rail Era loan | +2.6 \[+1.5, +3.7\] | +4 \[+3, +6\] |
| Rail Era baseline, no loan | +1.6 \[−0.6, +3.8\] | +1 \[−2, +3\] |

- **Loans are about 1 VP more overrated than the baseline, well within the noise.** Debt optimism does not explain game 5.
- **The general error is larger.** In the Canal Era the simulations put both final scores 14 to 19 VP too low, and the opponent's lower than the bot's own, so the bot's position looks about 4 VP better than it is.
- **Against people it can be far worse (check only, three games).** In games 3 and 5, which the bot lost, its Canal Era simulations expected £60 to £85 more later income than it got, and fewer further loans. In game 5 they put the opponent 44 to 59 VP too low. Game 4, which it won, does not show this. Games between our own bots do not contain much of what happened in game 5, so self-play data alone may not teach it.

**Position model plan (owner, 3 December): replaces step 4.** The bot values a move by letting its fast player finish the game many times. That player is weak (its top move matches the strong search's pick 18% of the time), and more simulations do not fix its errors. Instead, learn to judge a position from how games really ended: a small model takes a position (cash, income, tiles, links, cards, markets, rounds left) and predicts the final margin. The search then looks a turn or two ahead and asks the model, and the improved bot plays the next round of games.

1. **Collect:** search-vs-search self-play at 150 simulations with `tools/collect-games.mjs`, about 1,500–1,900 games in a 10-hour night. 5% of moves come from the fast player, so the data also covers positions the search would avoid. Each game stores its seed, moves and the search's own forecasts. From now on `tools/harness.mjs` saves moves in search runs too; the roughly 4,800 earlier search games kept only scores.
2. **Train:** start with a small set of meaningful inputs. Learn the basics from a large number of fast-player games, then correct with the search games. Also predict income, rail links and the parts of the score.
3. **Test before rebuilding anything:** on games held back whole, does the model predict the final margin better than today's simulations? Train on a quarter, a half and all of the games: if the error is still falling, more data helps; if it has levelled off short of the simulations, the model or its inputs are the problem. If it cannot win here, stop.
4. **Then** use it in the search, and judge by full-search games. Add opponents with other styles (for example early Rail coal and iron), since self-play shares the bot's blind spots.

The owner's online games stay a held-out check.

**Result (4 December): the position model predicts the final margin better than the simulations.** Trained on 2,215 of the 3,165 self-play games, after a start on 60,000 fast-player games. Tested at 2,000 positions from 606 held-back games against 200 fresh simulations per position. Typical error (root mean square) in VP:

| Prediction | All | Canal 1–5 | Canal 6–10 | Rail 1–5 | Rail 6–10 |
| --- | --- | --- | --- | --- | --- |
| Simulations, bias corrected | 17.9 | 25.0 | 20.9 | 12.5 | 9.4 |
| Position model | 17.1 | 24.2 | 19.4 | 12.4 | 9.3 |
| Average of the two | 17.0 | 24.3 | 19.5 | 11.8 | 8.6 |

- **The gain is small but clear:** 0.3 to 1.2 VP less error than the corrected simulations (95% range). Most of it is in the second half of the Canal Era. In the Rail Era the two are about level, and their average is better than either.
- **It is about 100 times faster** than one simulation (0.1 ms against 12 ms, measured with all cores busy).
- **More games help only a little:** on a larger set of held-back positions the error was 16.5 with a quarter of the games, 16.4 with half and 16.3 with all. Starting from fast-player games helped most when search games were few.
- **What this does not show:** that it picks better moves. Predicting who is ahead is not the same as telling two moves in one position apart. All of these are games between copies of our own bot. Only full-search games can settle it.
- **The model:** 96 inputs, a small neural network (64 and 32 units), trained in Python with PyTorch. Boosted trees were slightly worse. Files: `value.js`, `tools/position-*`, `results/2026-12-04/`.
- **Collapsed games:** in 16 of the 17 games with a player under 60 VP, that player's income had fallen to −5 or −6 after 2 to 5 loans. They are real debt traps, so they stay in the training data.

**Strength tests (4 December): the model in the search beats the current bot but loses to Deep.** The search stops each simulation after a few turns and asks the model. Paired deals with seats swapped, lengths fixed in advance; 95% ranges in brackets.

| Match | Games | Model side scored | Margin, VP |
| --- | --- | --- | --- |
| Screening: stop after 1, 2 or 4 turns, 1,000 simulations, against the current bot at 150 | 120 each | 46.3%, 63.7%, 86.7% | −11.9, +6.7, +20.2 |
| 4 turns, 1,000 simulations, against the current bot at 150, new deals | 200 | 75.5% [69.7, 81.3] | +15.8 [+11.9, +19.7] |
| 4 turns, 1,000 simulations (12 moves), against Deep (1,200 played out, 24 moves), in about a tenth of Deep's time | 80 | 45.0% [34.6, 55.4] | −2.0 [−6.5, +2.4] |
| 4 turns, 8,000 simulations (24 moves), against Deep, in about three quarters of Deep's time | 120 | 27.5% [19.6, 35.4] | −14.5 [−18.7, −10.3] |
| 8 turns at 500 against 4 turns at 1,000, about equal time | 120 | 48.3% [40.0, 56.6] | +0.3 [−3.3, +3.8] |
| 24 moves against 12, both 4 turns and 4,000 simulations | 120 | 32.5% [23.9, 41.1] | −8.0 [−12.9, −3.0] |

- **More search makes it worse.** With full playouts, 24 moves beat 12 (63.5%, 3 December); with the model, 24 lose. Likely reason, not yet proven: the model overrates some moves, and a wider list and more simulations find those moves more reliably.
- **Where it loses:** in the Rail Era. Against Deep at 8,000 simulations it was 2.7 VP ahead after the Canal Era and lost by 14.5. It builds few Rail Era Iron Works: 0.27 a game against Deep's 1.39, and 0.15 against 0.93 in the 24-move test, where it also entered Rail with 1.8 less income. `python/match_habits.py` compares the two sides of a match.
- **Next:** find which moves the model misjudges, starting with Rail Era Iron Works, by comparing it with many full playouts at the same positions. Then try averaging it with full playouts, and training on positions just after a move. Judge each against Deep at similar time.

**Retrained model beats Deep (5 December).** Night 2 (4–5 December) played 2,307 self-play games with the model bot, half of them against the 150-simulation bot. `position2` was trained on those games plus night 1's. On held-back positions from night 2 its error is 17.2 VP against `position1`'s 18.4, mostly better in the Rail Era; on night 1's positions the two are level. Against Deep, on the same 40 paired deals (80 games) where `position1` scored 45.0%, `position2` at 1,000 simulations stopping after 4 turns scored **66.9% [56.4, 77.3], +8.0 VP [3.2, 12.9]**. It now enters the Rail Era with more income than Deep (6.5 against 3.8). It is not on the page yet; see Next steps in the handoff.

**Monitoring and viewing (4 December, evening).** Dashboard: Brass Bot position model (a private dashboard), with the network, training curves per epoch, prediction errors, strength tests, overnight self-play and a game viewer that steps through self-play games on the board beside the model's predicted margin. Its data comes from `tools/dashboard-data.py` and `tools/board-pack.mjs`. Rerunning the 4 December training with per-epoch logging gave the same weights. The fits that start from fast-player games are at their best within 1 to 4 epochs, so longer training will not help: the limit is the data or the inputs.

**Match-my-score experiment (owner, 3 December).** The bot does not try to win. In each simulated game it looks at the gap between the two final scores and picks the move with the smallest average gap, so winning by 10 counts as badly as losing by 10. On the page: goal "Match my score", search "Max" (10,000 simulations over every move the bot allows, shared between the device's cores). Each Max move shows the predicted final scores, and the export keeps them.

- **First check, against the fast player (10 games, 150 simulations a move):** with "Beat the leader" the search won by 78 VP on average; with "Match my score" the average gap was 1.3 VP (margin −0.7), and 4 of the 10 games were exact ties. This is the easiest case: the opponent is weak and is exactly the player the simulations assume.
- **What it can show:** how well the bot predicts a real person. If the forecasts are right, games end close. A steady gap in one direction measures the simulations' bias. The money check suggests the bot will expect too low a score for a strong player and fall short.
- **What it cannot do:** play above its own strength. The goal only lets the bot ease off when it thinks it is ahead. It does not copy mistakes; it reacts to their effect on the predicted scores.
- **Link to Silver & Tesauro:** related, not the same. Their balancing changes how the simulated players move, so that errors cancel and the average result is right. This changes what the bot aims for, but it only works if the simulations are balanced in that sense. More simulations reduce noise, not bias.
- Keep these games apart from the position model's exam games, which use Deep and "Beat the leader".

**Order:** steps 1–2 as the next work item, and step 4 as the redesigned phase 2. Run 4 (sellWait) and the turn-search run finished on 2 December without a clear gain. Both sides of each run share the same simulated opponent, so those comparisons stay fair.

**Opponent strength setting (owner, 5 December).** The owner asked for a slider with presets, like the simulations slider, for how strong the opponent is inside the bot's simulations. Agreed basis: build the options in the engine, test each against today's fast opponent, and put on the page only the settings that test as good or better (a stronger simulated opponent is not automatically a stronger bot; see Silver & Tesauro). The page stays frozen during the exam games, which keep using Deep, the fast simulated opponent and "Beat the leader". Settings, all off by default: `CONFIG.oppNoise` (the opponent's randomness, 1.5 today; "Steadier" = lower) and `CONFIG.oppLook` / `oppLookWidth` (the opponent's first N simulated actions are chosen by playing its 6 best quickScore moves and asking the position model; needs the model). Measured cost on one position: look-ahead 4 makes a position2 search about 4 times slower (5.1 s against 1.3 s at 1,000), still faster than Deep; the steadier opponent costs nothing. A full search for the opponent at every move would be hundreds of times slower and was ruled out. Tests: `tools/queue-opp.sh` (steadier Deep against Deep, look-ahead position2 against position2, 120 games each), to run after night 3 and `queue-mix.sh`.

**Opponent strength results (6 December).** Steadier opponent (Deep with `oppNoise` 0.5 against Deep, 120 games): 45.8% [36.4, 55.2], −1.7 VP [−6.4, +3.1]: no gain, so it does not go on the page. Look-ahead opponent (position2 with `oppLook` 4 against position2, 120 games): 56.3% [47.3, 65.2], +1.8 VP [−2.4, +5.9]: leaning better but not confirmed (the range still includes 50%), at about 4 times the time per move. Decision: neither changes the default. Look-ahead is the only candidate for the page; it goes on as a preset after the exam games, labelled untested, only if the owner wants it, and a longer equal-time test is added to the queue list for later. Also from this queue, mix4 (120 games): 47.1% [39.3, 54.8]: no gain.

**position3 strength (6 December).** position3 against position2, both at 1,000 simulations, 120 games: 44.6% [35.9, 53.2], −0.9 VP [−4.7, +2.9]. Its small prediction gain did not turn into strength. Decision: position2 stays the bot's model; position3 is kept on file only.

**Reading list, in order** (links checked 2 December)

| Order | Resource | Why read it |
| --- | --- | --- |
| 1 | [Silver & Tesauro, "Monte-Carlo Simulation Balancing"](https://icml.cc/Conferences/2009/papers/500.pdf) (ICML 2009, PDF) | The most directly relevant. Tested on 5×5 and 6×6 Go with a softmax policy weighted over about a hundred simple patterns, close in shape to our weighted scoring |
| 2 | [Anthony, Tian & Barber, "Thinking Fast and Slow with Deep Learning and Tree Search"](https://arxiv.org/abs/1705.08439) (arXiv) | Expert Iteration, the basis for step 4: the slow search is the expert and the fast player imitates it. Our weighted player can stand in for the paper's network |
| 3 | [Albrecht & Stone, "Autonomous Agents Modelling Other Agents"](https://arxiv.org/abs/1709.08071) (arXiv, 46 pages) | A map of the whole field. Read section 4.1, "Policy Reconstruction", and skim the rest |
| 4 | [Cowling, Powley & Whitehouse, "Information Set Monte Carlo Tree Search"](https://eprints.whiterose.ac.uk/75048/1/CowlingPowleyWhitehouse2012.pdf) (2012, PDF) | Hidden cards (step 5), and the known weaknesses of guessing the hidden cards and then playing as if they were known |
| 5 | [Cazenave, "Playout Policy Adaptation"](https://www.lamsade.dauphine.fr/~cazenave/papers/rpagames.pdf) (PDF); follow-up by [Sironi, Cazenave & Winands](https://www.lamsade.dauphine.fr/~cazenave/papers/EnhancingPPAForGGP.pdf) (PDF) | Improving the simulation player during a single search. The follow-up found it helps to update the policy for all players in proportion to their payoffs, not only the winner's |
| 6 | [Schadd & Winands, "Best-Reply Search for Multi-Player Games"](https://dke.maastrichtuniversity.nl/m.winands/documents/BestReplySearch.pdf) (PDF) | For 3–4 players later: only the opponent with the strongest counter move gets to move |

## Machine-learning options

Search guided by learned networks (the AlphaZero family) is the strongest realistic target for Brass. Cheaper steps first will make it work better: automatic weight tuning and a learned evaluation each give real gains, and they build the tooling it needs.

Brass suits search-based learning: it is deterministic apart from card draws and market tiles, the hidden information is modest (the opponent's hand, deck order, face-down market tiles), games are short (about 80 actions), and we have an exact simulator. Pure reinforcement learning without search fits it less well: the action space is large and varies by position, and reward arrives only at the end of each era.

| Approach | What is learned | Fit for Brass | Effort | Compute |
| --- | --- | --- | --- | --- |
| Automatic weight tuning (CMA-ES or SPSA) | The roughly 20 numbers inside the heuristic | Good first step; directly improves playouts | Low: a script around the arena | Hours to a day on a laptop CPU |
| Learned evaluation (linear model, gradient-boosted trees, then a small network) | Expected final VP margin from a position | Strong: lets playouts stop early and spend the budget on more candidates | Medium: features, self-play data, training script | A day or two of self-play on a CPU |
| Information-set MCTS (ISMCTS) | Nothing learned; a better search | Good: builds a tree over both players' replies under sampled hidden cards | Medium | Same per-move budget, used better |
| AlphaZero-style expert iteration (policy + value network) | Which moves to look at (policy) and who is winning (value) | Best long-term ceiling; this is how strong bots for complex board games are built | High: encodings, training loop, network in the browser | Days to weeks on a laptop; a GPU helps |
| Pure reinforcement learning (PPO with action masking) | A policy directly from rewards | Weak: inefficient on samples with a large, changing action space and late rewards | Medium to high | Large |
| Opponent modelling from the user's games | The user's tendencies | Useful for card inference, but a few dozen games is too little data to train on | Low to medium | Small |

**Design notes for the AlphaZero route.**

- **State encoding:** one feature vector per building space (empty, industry, level, owner, flipped, cubes), per link (empty, canal, rail, owner), per player (money, income level, VP, tiles left per industry and level, link tiles left), plus the markets, the Distant Cotton Market position and tiles left, era, round, actions left, and the player's own hand as card counts.
- **Action encoding:** a single flat index is awkward because moves have parts. Factor each move into a type, then location and space or link, then industry, then the discard, and let the network score each part. Mask out illegal options with the engine's legal-move list.
- **Hidden information:** keep the current approach of sampling the opponent's hand and the deck before each search. It is a known compromise for card games and works well when hidden information is limited, as here.
- **Deployment:** train in Python (PyTorch) against a fast copy of the engine. Export the network to ONNX and run it in the phone page with ONNX Runtime Web, so the table experience stays the same.

## Roadmap

Each phase must beat the bot before it in a fair head-to-head before it replaces it, and phases 1–3 fit on a laptop CPU.

*(Text version of the artifact's roadmap diagram.)*

1. **Evaluation harness and speed.** Paired seeds with swapped seats, JSON results, Fast vs Deep comparison. Apply and undo instead of cloning in rollouts; self-play on every core. *Gate: the harness reliably tells Deep from Fast.*
2. **Tune the heuristic weights.** Move every weight into one config; tune with CMA-ES on self-play. Keep a change only if it beats the baseline in paired games. *Gate: tuned bot beats today's bot in paired games.*
3. **Learned evaluation.** Self-play positions labelled with the final VP margin; train a value model. Stop rollouts early and spend the saved time on more candidates. *Gate: beats the tuned bot at equal thinking time.*
4. **Better search.** ISMCTS tree over both players' replies; plan both actions of a turn together. Infer the opponent's cards from what they discard and keep. *Gate: beats phase 3 and holds its own in games against the owner.*
5. **AlphaZero-style training.** Policy and value network guide the search; improved by repeated self-play. Trained in PyTorch, exported to ONNX, run in the phone page.

Target: winning scores around 150 VP, competitive with the owner.

**Changed 2 December:** the phases above show the earlier plan for phase 2. It now starts with the simulated opponent, then fits the fast player's weights to the search bot's own decisions instead of tuning them to win self-play (see "Opponent model plan"). The gate is unchanged, but is judged with the full search on.

The phases build on each other. The harness is needed to measure anything. The tuned heuristic makes better training data for the value model. The value model and better search are the parts that AlphaZero-style training replaces with learned networks.

**How to measure progress.**

- **Paired games:** play every match on the same set of seeds twice, with seats swapped, so card luck cancels out. Report win rate and average VP margin with a confidence interval, and add games until the interval is clear of zero.
- **Fixed thinking time:** compare bots at the same time per move, not the same number of simulations, since a learned model makes each simulation slower.
- **A ladder of past versions:** keep every accepted bot and check new ones against the last few, so an improvement against one version is not a weakness against another.
- **The real test:** games against the owner, with a log of the bot's moves for review, and feedback exports turned into rule tests. Success is the bot's winning scores approaching the owner's typical 150 VP.

**Compute on a laptop.** At about 50 games per second from the opening per core, a laptop with 8 cores could play on the order of a million fast heuristic games a day. That is plenty for phases 1–3. Phase 5 is far slower because every move runs a network-guided search, and it would likely need days to weeks of training. A GPU, or a rewrite of the engine in a faster language for training only, would cut that substantially.

## Study guide: automatic weight tuning

To prepare for roadmap phase 2, learn one tuning algorithm (SPSA first, then CMA-ES), how to tell whether a tuned bot is really better (paired games and SPRT), and why every result is noisy. Computer chess solved this problem first, so most of the material comes from there. Links come from web searches on 30 November 2026; the pages themselves were not opened, so one may have moved.

| Order | Topic | Resource | Why read it |
| --- | --- | --- | --- |
| 1 | The problem | [Automated Tuning](https://www.chessprogramming.org/Automated_Tuning) (Chess Programming Wiki) | Overview of tuning evaluation and search weights, and why measuring playing strength is the hard part |
| 2 | SPSA | [Stockfish's Tuning Method](https://chessprogramming.org/Stockfish%27s_Tuning_Method) (Chess Programming Wiki) | The idea in plain terms: play "weight nudged up" against "weight nudged down" and move toward the winner; also shows how many fast games it takes |
| 3 | SPSA | [zamar/spsa](https://github.com/zamar/spsa) (GitHub) | A short, readable SPSA tuner built around games instead of a formula |
| 4 | SPSA | [Spall, "Implementation of the Simultaneous Perturbation Algorithm"](http://www.jhuapl.edu/spsa/PDF-SPSA/Spall_Implementation_of_the_Simultaneous.PDF) (PDF) | The original practical guide that zamar/spsa follows, including how to choose step sizes; the link is from that repository and may have moved |
| 5 | CMA-ES | [Hansen, "The CMA Evolution Strategy: A Tutorial"](https://arxiv.org/abs/1604.00772) (arXiv) | The standard introduction; read sections 0–2 for intuition and skip the derivations |
| 6 | CMA-ES | [Auger & Hansen, CMA-ES tutorial slides, GECCO 2013](https://web.archive.org/web/20240622072737/http://www.cmap.polytechnique.fr/~nikolaus.hansen/gecco2013-CMA-ES-tutorial.pdf) (archived PDF) | A lighter, visual version of the same material |
| 7 | CMA-ES in practice | [Optuna CmaEsSampler documentation](https://optuna.readthedocs.io/en/stable/reference/samplers/generated/optuna.samplers.CmaEsSampler.html) | How to run CMA-ES in a few lines of Python; the objective function would call Node to play a batch of games |
| 8 | CMA-ES in practice | [Introduction to CMA-ES Based Sampler](https://medium.com/optuna/introduction-to-cma-es-sampler-ee68194c8f88) (Optuna blog) | When to use the sampler and when not to |
| 9 | CMA-ES in practice | [cmaes library](https://github.com/knshnb/cmaes) (GitHub) | The library behind Optuna's sampler; usable on its own |
| 10 | Measuring improvement | [Sequential Probability Ratio Test](https://chessprogramming.org/SPRT) (Chess Programming Wiki) | The standard way to decide when enough games have been played to accept or reject a change |
| 11 | Measuring improvement | [Engine testing guide: SPRT](https://dannyhammer.github.io/engine-testing-guide/sprt.html) and [full guide](https://dannyhammer.github.io/engine-testing-guide/print.html) (Danny Hammer) | A friendlier walkthrough of testing every change, gainer vs non-regression bounds, and reading the result |
| 12 | Measuring improvement | [Fishtest Mathematics](https://official-stockfish.github.io/docs/fishtest-wiki/Fishtest-Mathematics.html) (Stockfish) | Optional depth: the statistics behind Stockfish's distributed testing |
| 13 | Later (phase 3) | [Texel's Tuning Method](https://www.chessprogramming.org/Texel%27s_Tuning_Method) (Chess Programming Wiki) | Fitting weights so an evaluation predicts game results, without playing new games; the bridge to a learned evaluation |
| 14 | Later (phase 3) | [Ethereal tuning paper](https://github.com/AndyGrant/Ethereal/blob/master/Tuning.pdf) (PDF on GitHub) | A worked write-up of the same approach in a real engine |
| 15 | Optional | [Bayesian SPSA for chess engines](https://arxiv.org/abs/2205.15602) (arXiv) | A variant of SPSA aimed at the cost of noisy tuning |
| 16 | Background | [Browne et al., "A Survey of Monte Carlo Tree Search Methods"](https://doi.org/10.1109/TCIAIG.2012.2186810) (IEEE, 2012; [PDF](https://turing.iimas.unam.mx/~luis/cursos/IA2022-1/lecturas/SurveyMCTS.pdf)) | The family of search methods the bot belongs to; context, not needed to tune weights |

**How it maps to Brass Bot**

- **What gets tuned:** the roughly 20 numbers in `quickScore` (money-to-VP rate, flip chances, bonuses and penalties). Move them into one config object first.
- **What a "game" is:** a full game between the candidate weights and the baseline, policy against policy (about 50 games per second per core from the opening). Use full search games only to confirm the final result.
- **Fair comparisons:** play every deal twice with seats swapped, so card luck cancels out (roadmap phase 1).
- **Accepting a result:** a tuned set replaces the baseline only after it wins a paired match that passes an SPRT-style test, then a check with full search on.
- **Setups:** tune on the 2-player games first; 3–4 player games need their own check, because the simulated players behave differently there.

**Suggested path:** read rows 1–3 and 10, then have Claude Code build the paired-game harness, then tune with SPSA, and move to Optuna's CMA-ES if SPSA stalls.

## Running locally and continuing with Claude Code

The project ships as `brass-bot.zip`. It needs only Node.js 18 or newer: no npm packages, no network, no GPU.

1. Unzip it, open a terminal in `brass-bot/`, and run `npm run check`. You should see 33 tests pass, the fuzz games report 0 errors, 40 of 40 live games tracked, and the page built. \`node live.js full-4p\` (or any setup) runs the live check for other setups.
2. Open `dist/index.html` in a browser to use the table page offline. It works on a phone too if you copy the file there.
3. Put the folder under git (`git init`, then commit) before changing anything, so every experiment can be compared and rolled back.
4. Start Claude Code in the folder. It reads `CLAUDE.md` automatically: what the project is, every rule decision you confirmed, the code conventions (especially `setTile` and the `U` placeholder for hidden cards), the feedback loop and the roadmap.
5. For background, point it at this document and at `references/`, which holds the three rulebooks (PDF and text) and the photos of your board, player mat, player aid and market tiles.

Good first requests for Claude Code:

- "Build the evaluation harness from the roadmap: paired seeds with swapped seats, JSON results, and a Fast vs Deep comparison."
- "Pull the weights in `quickScore` into one config object, then write a CMA-ES tuner that plays the bot against the current baseline."
- "Here is the feedback export from my last game: reproduce each entry, fix the rule, and add a test."

On a laptop, multi-core self-play can use Node's `worker_threads`. The phone page keeps working throughout: rebuild it with `npm run build` after changing the engine or bot.
