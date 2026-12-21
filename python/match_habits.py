"""What each side of a harness match does differently: actions, money, income and points per game, A against B.

    .venv/bin/python python/match_habits.py results/2026-12-04/value-deep8000.jsonl [more files]
"""
import json, sys
from collections import Counter
from pathlib import Path
from statistics import mean, stdev

sys.path.insert(0, str(Path(__file__).resolve().parent))
from brass import engine as E  # noqa: E402


def habits(g, variant='alt-2p'):
    s = E.new_game(seed=g['deal'], start_player=0, variant_id=variant)
    c = [Counter(), Counter()]
    for m in g['moves']:
        p, era = E.current_player(s), s['era']
        c[p][f"{era} {m['type']}"] += 1
        if m['type'] == 'build': c[p][f"{era} build {m['ind']}"] += 1
        E.apply_move(s, m, trust=True)
        if era == 'canal' and s['era'] == 'rail':
            for q, pl in enumerate(s['players']):
                c[q]['VP after Canal'] = pl['vp']; c[q]['income entering Rail'] = E.income_level(pl['incomeSpace']); c[q]['money entering Rail'] = pl['money']
    assert [pl['vp'] for pl in s['players']] == g['vp'], f"deal {g['deal']}: scores differ"
    for q, pl in enumerate(s['players']):
        c[q]['final VP'] = pl['vp']; c[q]['final income'] = E.income_level(pl['incomeSpace'])
    a = g['seatA']
    return c[a], c[1 - a]


for f in sys.argv[1:]:
    lines = [json.loads(l) for l in open(f)]
    variant = lines[0].get('config', {}).get('variant') or 'alt-2p'
    rows = [habits(g, variant) for g in lines[1:]]
    print(f'\n{f}: {len(rows)} games\n{"per game":24}{"A":>8}{"B":>8}{"A-B":>8}{"  +-95%":>8}')
    for k in sorted({k for r in rows for c in r for k in c}):
        d = [a[k] - b[k] for a, b in rows]
        print(f'{k:24}{mean(a[k] for a, _ in rows):8.2f}{mean(b[k] for _, b in rows):8.2f}{mean(d):8.2f}{1.96 * stdev(d) / len(d) ** .5:8.2f}')
