"""Prediction error of saved models on the same held-back positions (seed % 10 in 0-1), by phase.

    .venv/bin/python tools/position-compare-models.py models/position1.json data/model/position2.json --sets search,search2
"""
import argparse, json
import numpy as np

ap = argparse.ArgumentParser()
ap.add_argument('models', nargs='+')
ap.add_argument('--sets', default='search,search2')
a = ap.parse_args()

def load(name):
    info = json.load(open(f'data/model/{name}.json')); n = info['rows']
    x = np.fromfile(f'data/model/{name}.x.f32', np.float32).reshape(n, -1)
    y = np.fromfile(f'data/model/{name}.y.f32', np.float32).reshape(n, -1)
    m = np.fromfile(f'data/model/{name}.meta.f64', np.float64).reshape(n, -1)
    return x, y, {k: m[:, i] for i, k in enumerate(info['meta'])}, info

def predict(path, x):  # same arithmetic as value.js
    w = json.load(open(path))
    h = np.clip((x - np.array(w['mean'])) / np.array(w['sd']), -6, 6)
    for k, l in enumerate(w['layers']):
        h = h @ np.array(l['w']).reshape(l['m'], l['n']).T + np.array(l['b'])
        if k < len(w['layers']) - 1: h = np.maximum(h, 0)
    return h[:, 0] * w['tSd'][0] + w['tMean'][0]

for name in a.sets.split(','):
    x, y, m, info = load(name)
    t = (m['seed'].astype(int) % 10) < 2
    x, y = x[t], y[t, 0]
    rail, rnd = m['rail'][t], m['round'][t]
    phases = {'all': np.ones(len(y), bool), 'Canal 1-5': (rail == 0) & (rnd <= 5), 'Canal 6-10': (rail == 0) & (rnd > 5),
              'Rail 1-5': (rail == 1) & (rnd <= 5), 'Rail 6-10': (rail == 1) & (rnd > 5)}
    print(f'\n{name}: {int(len(set(m["seed"][t])))} held-back games, {len(y)} positions. RMSE (VP) of the predicted final margin')
    print(f'{"":34}' + ''.join(f'{k:>12}' for k in phases) + f'{"corr":>8}')
    preds = {p: predict(p, x) for p in a.models}
    for p, pr in preds.items():
        print(f'{p:34}' + ''.join(f'{np.sqrt(np.mean((pr[s] - y[s]) ** 2)):12.2f}' for s in phases.values()) + f'{np.corrcoef(pr, y)[0, 1]:8.3f}')
    if len(preds) == 2:  # paired difference in squared error, with a 95% interval over games
        (p1, a1), (p2, a2) = preds.items()
        d = (a2 - y) ** 2 - (a1 - y) ** 2; g = m['seed'][t]
        per = np.array([d[g == s].mean() for s in np.unique(g)])
        print(f'second minus first, mean squared error per game: {per.mean():+.1f} (+-{1.96 * per.std(ddof=1) / len(per) ** .5:.1f})')
