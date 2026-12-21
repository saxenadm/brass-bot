"""Model against fresh simulations (tools/position-sims.mjs). .venv/bin/python tools/position-compare.py <file.jsonl>"""
import json, sys
import numpy as np
R = [json.loads(l) for l in open(sys.argv[1])]
g = lambda k: np.array([r[k] for r in R], float)
test, rail, rnd, real, sim, model, sd = (g(k) for k in ('test', 'rail', 'round', 'real', 'sim', 'model', 'sd'))
phase = (rail * 2 + (rnd > 5)).astype(int); cal = np.zeros(len(R)); c = test == 0; t = test == 1
for p in range(4):
    cal[phase == p] = np.polyval(np.polyfit(sim[c & (phase == p)], real[c & (phase == p)], 1), sim[phase == p])
names = {'simulations': sim, 'simulations, bias corrected': cal, 'model': model}
for w in (0.5,): names['half model, half corrected simulations'] = w * model + (1 - w) * cal
seeds = np.array([r['seed'] for r in R])[t]; u, inv = np.unique(seeds, return_inverse=True); rng = np.random.default_rng(0)
B = [np.bincount(rng.integers(0, len(u), len(u)), minlength=len(u))[inv] for _ in range(1000)]
rm = lambda p, q: np.sqrt(np.mean((p[q] - real[q]) ** 2))
print(f"{t.sum()} positions from {len(u)} held-back games; simulation noise about {np.sqrt(np.mean(sd[t]**2)/200):.1f} VP")
print(f"one simulation {g('msSim').mean():.2f} ms, model {g('msModel').mean():.3f} ms")
print(f"{'':42}{'all':>7}{'Canal 1-5':>11}{'Canal 6-10':>11}{'Rail 1-5':>11}{'Rail 6-10':>11}{'bias':>7}   difference from corrected simulations")
for n, p in names.items():
    d, e = (p[t] - real[t]) ** 2, (cal[t] - real[t]) ** 2
    ci = np.percentile([np.sqrt((b * d).sum() / b.sum()) - np.sqrt((b * e).sum() / b.sum()) for b in B], [2.5, 97.5])
    print(f"{n:42}{rm(p, t):7.2f}" + ''.join(f'{rm(p, t & (phase == k)):11.2f}' for k in range(4)) + f"{(p[t]-real[t]).mean():7.2f}   [{ci[0]:+.2f}, {ci[1]:+.2f}]")
