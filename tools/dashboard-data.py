"""Write the data files behind the Brass Bot model dashboard (a claude.ai Data artifact) into results/dashboard/.

  .venv/bin/python tools/dashboard-data.py [--train results/2026-12-05/position1-rerun.json] [--games data/selfplay/night2.jsonl]

Each file is {rows, meta}; meta carries this script's own text, so every number can be traced. Reads: a training run of
tools/position-train.py, the strength-test logs in results/*/queue-value*.log, and a self-play file with its log.
"""
import argparse, json, re, statistics
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
ap = argparse.ArgumentParser()
ap.add_argument('--train', default='results/2026-12-05/position1-rerun.json')
ap.add_argument('--games', default='data/selfplay/night2.jsonl')
ap.add_argument('--games-log', default='results/2026-12-05/queue-night2.log')
ap.add_argument('--out', default='results/dashboard')
a = ap.parse_args()
OUT = ROOT / a.out; OUT.mkdir(parents=True, exist_ok=True)
CODE = Path(__file__).read_text()
NOW = datetime.now(timezone.utc).isoformat(timespec='seconds')


def write(name, rows, inputs):
    meta = [{'label': 'dashboard-data.py', 'value': CODE, 'type': 'code', 'lang': 'python'},
            {'label': 'Input', 'value': ', '.join(inputs)}, {'label': 'Made', 'value': NOW}]
    (OUT / f'{name}.json').write_text(json.dumps({'rows': rows, 'meta': meta}, allow_nan=False))
    print(f'{name}: {len(rows)} rows')


# ---- The network: layers, inputs by group, outputs ----
r = json.load(open(ROOT / a.train))
sizes = [len(r['inputs'])] + r['hidden'] + [len(r['targets'])]
layers = [{'layer': 'Inputs', 'units': sizes[0], 'weights': 0, 'activation': ''}]
for i, n in enumerate(sizes[1:]):
    last = i == len(sizes) - 2
    layers.append({'layer': 'Outputs' if last else f'Hidden {i + 1}', 'units': n, 'weights': sizes[i] * n + n, 'activation': '' if last else 'ReLU'})
write('network', layers, [a.train])

CLOCK = {'rail', 'roundsLeftEra', 'roundsLeft', 'canalLeft', 'loans', 'myActions', 'oppActions', 'myTurnToCome', 'oppTurnToCome'}
def group(n):
    if n in CLOCK: return 'Game clock'
    if n.startswith('me.'): return 'Me'
    if n.startswith('opp.'): return 'Opponent'
    if n.startswith('hand'): return 'My hand'
    return 'Shared board'
write('inputs', [{'group': group(n), 'input': n, 'index': i} for i, n in enumerate(r['inputs'])], [a.train])
write('outputs', [{'output': n, 'loss_weight': 1.0 if i == 0 else 0.1, 'used_by_search': 'yes' if i == 0 else 'no'} for i, n in enumerate(r['targets'])], [a.train])

# ---- Training: every epoch of every fit, and the test errors ----
write('history', [{k: h[k] for k in ('fit', 'epoch', 'lr', 'train_loss', 'val_rmse', 'rows', 'seconds')} for h in r['history']], [a.train])
tests = []
for name, m in r['models'].items():
    row = {'model': name, 'all': round(m['rmse'], 2)}
    row.update({p: round(v, 2) for p, v in zip(r['phases'], m['phases'])})
    row.update({'bias': round(m['bias'], 2), 'diff_low': round(m['diff_vs_corrected'][0], 2), 'diff_high': round(m['diff_vs_corrected'][1], 2)})
    tests.append(row)
write('test_errors', tests, [a.train])

# ---- Strength tests: the FINAL line of each match ----
LABELS = {
    'value-t1': ('Screening: model, stop after 1 turn, 1,000 sims', 'current bot, 150 sims'),
    'value-t2': ('Screening: model, 2 turns, 1,000 sims', 'current bot, 150 sims'),
    'value-t4': ('Screening: model, 4 turns, 1,000 sims', 'current bot, 150 sims'),
    'value-confirm': ('Model, 4 turns, 1,000 sims (new deals)', 'current bot, 150 sims'),
    'value-deep': ('Model, 4 turns, 1,000 sims, 12 moves', 'Deep: 1,200 sims played out, 24 moves'),
    'value-deep8000': ('Model, 4 turns, 8,000 sims, 24 moves', 'Deep: 1,200 sims played out, 24 moves'),
    'value-t8': ('Model, 8 turns, 500 sims', 'model, 4 turns, 1,000 sims'),
    'value-moves24': ('Model, 24 moves, 4,000 sims', 'model, 12 moves, 4,000 sims'),
}
pat = re.compile(r'FINAL (\d+) deals \((\d+) games\): A score ([\d.]+)% \[([\d.-]+), ([\d.-]+)\].*margin ([+-]?[\d.]+) VP \[([+-]?[\d.]+), ([+-]?[\d.]+)\]')
strength, logs = [], sorted(ROOT.glob('results/*/queue-value*.log'))
for log in logs:
    cur = None
    for line in log.read_text().splitlines():
        m = re.match(r'Results: (\S+)', line)
        if m and cur:
            key = Path(m.group(1)).stem
            if key in LABELS:
                strength.append({'match': key, 'player': LABELS[key][0], 'opponent': LABELS[key][1], 'date': log.parent.name, **cur})
            cur = None
        m = pat.search(line)
        if m:
            g = [float(x) for x in m.groups()]
            cur = {'games': int(g[1]), 'score': g[2], 'score_low': g[3], 'score_high': g[4], 'margin': g[5], 'margin_low': g[6], 'margin_high': g[7]}
order = list(LABELS)
strength.sort(key=lambda x: order.index(x['match']))
write('strength', strength, [str(p.relative_to(ROOT)) for p in logs])

# ---- Overnight self-play ----
games, settings = [], None
p = ROOT / a.games
if p.exists():
    for line in p.read_text().splitlines():
        try: g = json.loads(line)
        except json.JSONDecodeError: continue
        if 'settings' in g and settings is None: settings = g
        if 'moves' not in g: continue
        o = g.get('other')
        model_seats = [0, 1] if o is None else [1 - o]
        games.append({'n': len(games) + 1, 'seed': g['seed'], 'opponent': 'itself' if o is None else 'current bot',
                      'vp_a': g['vp'][0], 'vp_b': g['vp'][1], 'model_margin': None if o is None else g['vp'][1 - o] - g['vp'][o],
                      'moves': len(g['moves']), 'minutes': round(g['ms'] / 60000, 2)})
write('selfplay_games', games, [a.games])
prog = []
lp = ROOT / a.games_log
if lp.exists():
    for line in lp.read_text().splitlines():
        m = re.match(r'(\d+) games, (\d+) an hour', line)
        if m: prog.append({'games': int(m.group(1)), 'per_hour': int(m.group(2))})
started = settings['started'] if settings else None
write('selfplay_progress', prog, [a.games_log])
write('selfplay_summary', [{'started': started, 'games': len(games), 'target_hours': 10,
                            'vs_itself': sum(g['opponent'] == 'itself' for g in games), 'vs_current': sum(g['opponent'] != 'itself' for g in games),
                            'model_margin_vs_current': round(statistics.mean([g['model_margin'] for g in games if g['model_margin'] is not None]), 1) if any(g['model_margin'] is not None for g in games) else None,
                            'avg_vp': round(statistics.mean([(g['vp_a'] + g['vp_b']) / 2 for g in games]), 1) if games else None,
                            'updated': NOW}], [a.games, a.games_log])
