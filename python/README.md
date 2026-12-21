# Brass Bot in Python

Agreed 4 December 2026: Python for training, analysis and new tools; JavaScript for fast simulations and the phone page.

| File | What it is | JavaScript twin |
| --- | --- | --- |
| `brass/data.py` | Tiles, maps, decks | `data.js` |
| `brass/engine.py` | Rules: `new_game`, `legal_moves`, `apply_move` | `engine.js` |
| `brass/inputs.py` | The position model's inputs | `value.js` |
| `check_port.py` | Proves the twins agree, step by step | `tools/port-digest.mjs` |
| `match_habits.py` | What each side of a harness match did differently (actions, income, points by era) | none |

**A rule or input changed on one side must be changed on the other**, then run `check_port.py`. The bot (heuristic player and search) is still JavaScript only.

Set up once, inside the project's own virtual environment: `python3 -m venv .venv && .venv/bin/pip install -r requirements.txt` (versions pinned there)

Training and dashboard tools in Python live in `tools/`: `position-train.py`, `position-plot.py`, `position-compare.py`, `dashboard-data.py`. The board drawing is JavaScript only (`board.js`), because the page and the dashboard run in a browser.

Try it, from the `python` folder with `../.venv/bin/python`:

```python
import random
from brass import engine as E

s = E.new_game(seed=1, start_player=0)
while not s['gameOver']:
    E.apply_move(s, random.choice(E.legal_moves(s)), trust=True)
print([p['vp'] for p in s['players']])
```
